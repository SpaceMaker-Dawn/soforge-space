import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import WebSocket, { WebSocketServer } from 'ws'
import type { BrowserWindow } from 'electron'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ComfyBridge } from '../../src/main/comfy'
import { IPC, type ComfyEvent } from '../../src/shared/ipc'

vi.mock('electron', () => ({ BrowserWindow: class {} }))

function fakeWindow() {
  return {
    isDestroyed: () => false,
    webContents: { send: vi.fn() },
  } as unknown as BrowserWindow
}

async function close(server: Server | WebSocketServer): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve())
  })
}

async function endpointOf(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ComfyBridge', () => {
  it('forwards events to a replacement window and main-process listeners', async () => {
    const server = createServer()
    const sockets = new WebSocketServer({ server })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    const first = fakeWindow()
    const second = fakeWindow()
    const bridge = new ComfyBridge(first)
    const events: ComfyEvent[] = []
    bridge.onEvent((event) => events.push(event))

    try {
      sockets.on('connection', (socket) => {
        socket.send(JSON.stringify({ type: 'progress', data: { value: 1 } }))
      })
      await bridge.connect(endpoint, 'client-1')
      await vi.waitFor(() => expect(events).toHaveLength(1))

      bridge.setWindow(second)
      const connection = [...sockets.clients][0]!
      connection.send(JSON.stringify({ type: 'progress', data: { value: 2 } }))
      await vi.waitFor(() => expect(events).toHaveLength(2))

      expect(first.webContents.send).toHaveBeenCalledTimes(1)
      expect(second.webContents.send).toHaveBeenCalledWith(IPC.comfyEvent, {
        clientId: 'client-1',
        type: 'progress',
        data: { value: 2 },
      })
      expect(events.map((event) => event.clientId)).toEqual(['client-1', 'client-1'])
    } finally {
      bridge.dispose()
      await close(sockets)
      await close(server)
    }
  })

  it('cancels a running prompt through the targeted jobs API before queue inspection', async () => {
    const requests: string[] = []
    const server = createServer((request, response) => {
      requests.push(`${request.method} ${request.url}`)
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify({ cancelled: true }))
    })
    const endpoint = await endpointOf(server)
    const bridge = new ComfyBridge(fakeWindow())
    try {
      expect(await bridge.stop(endpoint, 'prompt-1')).toEqual({ interrupted: true, removed: false })
      expect(requests).toEqual(['POST /api/jobs/prompt-1/cancel'])
      expect(requests.some((entry) => entry.includes('/interrupt'))).toBe(false)
    } finally {
      bridge.dispose()
      await close(server)
    }
  })

  it('accepts an empty successful jobs cancellation response', async () => {
    const server = createServer((_request, response) => {
      response.statusCode = 200
      response.end()
    })
    const endpoint = await endpointOf(server)
    const bridge = new ComfyBridge(fakeWindow())
    try {
      expect(await bridge.stop(endpoint, 'prompt-1')).toEqual({ interrupted: false, removed: false })
    } finally {
      bridge.dispose()
      await close(server)
    }
  })

  it('removes pending prompts on older engines and accepts an empty delete response', async () => {
    const requests: string[] = []
    let queueReads = 0
    const server = createServer((request, response) => {
      requests.push(`${request.method} ${request.url}`)
      if (request.url === '/api/jobs/prompt-1/cancel') {
        response.statusCode = 404
        response.end()
        return
      }
      if (request.url === '/queue' && request.method === 'GET') {
        queueReads += 1
        response.setHeader('content-type', 'application/json')
        response.end(JSON.stringify(queueReads === 1
          ? { queue_running: [], queue_pending: [[1, 'prompt-1']] }
          : { queue_running: [], queue_pending: [] }))
        return
      }
      response.statusCode = 200
      response.end()
    })
    const endpoint = await endpointOf(server)
    const bridge = new ComfyBridge(fakeWindow())
    try {
      expect(await bridge.stop(endpoint, 'prompt-1')).toEqual({ interrupted: false, removed: true })
      expect(requests).toEqual([
        'POST /api/jobs/prompt-1/cancel',
        'GET /queue',
        'POST /queue',
        'GET /queue',
      ])
      expect(requests.some((entry) => entry.includes('/interrupt'))).toBe(false)
    } finally {
      bridge.dispose()
      await close(server)
    }
  })

  it('reports a pending-to-running race instead of claiming removal', async () => {
    let queueReads = 0
    const server = createServer((request, response) => {
      if (request.url === '/api/jobs/prompt-1/cancel') {
        response.statusCode = 404
        response.end()
        return
      }
      if (request.url === '/queue' && request.method === 'GET') {
        queueReads += 1
        response.setHeader('content-type', 'application/json')
        response.end(JSON.stringify(queueReads === 1
          ? { queue_running: [], queue_pending: [[1, 'prompt-1']] }
          : { queue_running: [[0, 'prompt-1']], queue_pending: [] }))
        return
      }
      response.statusCode = 200
      response.end()
    })
    const endpoint = await endpointOf(server)
    const bridge = new ComfyBridge(fakeWindow())
    try {
      await expect(bridge.stop(endpoint, 'prompt-1')).rejects.toThrow('不支持按任务取消')
    } finally {
      bridge.dispose()
      await close(server)
    }
  })

  it('reports unsupported running-job cancellation on older engines without global interruption', async () => {
    const requests: string[] = []
    const server = createServer((request, response) => {
      requests.push(`${request.method} ${request.url}`)
      if (request.url === '/api/jobs/prompt-1/cancel') {
        response.statusCode = 404
        response.end()
        return
      }
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify({ queue_running: [[0, 'prompt-1']], queue_pending: [] }))
    })
    const endpoint = await endpointOf(server)
    const bridge = new ComfyBridge(fakeWindow())
    try {
      await expect(bridge.stop(endpoint, 'prompt-1')).rejects.toThrow('不支持按任务取消')
      expect(requests.some((entry) => entry.includes('/interrupt'))).toBe(false)
    } finally {
      bridge.dispose()
      await close(server)
    }
  })

  it('stops reading an image as soon as the streamed size exceeds 50 MB', async () => {
    const chunk = new Uint8Array(1024 * 1024)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new ReadableStream({
      start(controller) {
        for (let index = 0; index < 50; index += 1) controller.enqueue(chunk)
        controller.enqueue(new Uint8Array(1))
        controller.close()
      },
    }), { headers: { 'content-type': 'image/png' } })))
    const bridge = new ComfyBridge(fakeWindow())
    await expect(bridge.readImage('http://127.0.0.1:8188', {
      filename: 'large.png',
      subfolder: '',
      type: 'output',
    })).rejects.toThrow()
  })
})
