import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react';
import type { Placement } from '@floating-ui/react';
import { CircleAlert } from 'lucide-react';
import { cloneElement, useCallback, useEffect, useId, useRef, useState } from 'react';
import type {
  HTMLProps,
  KeyboardEvent,
  MouseEvent,
  ReactElement,
  ReactNode,
  Ref
} from 'react';
import { cx, Portal, useControllableState } from '../utils.js';
import { UiButton } from './UiButton.js';

export type UiPopconfirmPlacement = Placement;

export interface UiPopconfirmProps {
  children: ReactElement;
  title: ReactNode;
  description?: ReactNode;
  okText?: string;
  cancelText?: string;
  okVariant?: 'primary' | 'danger';
  placement?: Placement;
  disabled?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onConfirm?: () => void | Promise<void>;
  onConfirmError?: (error: unknown) => void;
  onCancel?: () => void;
  className?: string;
}

type PopconfirmChild = ReactElement<HTMLProps<Element>> & {
  ref?: Ref<Element>;
};

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

export function UiPopconfirm({
  children,
  title,
  description,
  okText = '确定',
  cancelText = '取消',
  okVariant = 'primary',
  placement = 'top',
  disabled = false,
  open,
  defaultOpen = false,
  onOpenChange,
  onConfirm,
  onConfirmError,
  onCancel,
  className
}: UiPopconfirmProps) {
  const child = children as PopconfirmChild;
  const childProps = child.props;
  const childRef = (
    (childProps as HTMLProps<Element> & { ref?: Ref<Element> }).ref ??
    Object.getOwnPropertyDescriptor(child, 'ref')?.value
  ) as Ref<Element> | undefined;
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const triggerRef = useRef<Element | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const confirmingRef = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [currentOpen, setOpen] = useControllableState<boolean>({
    value: open,
    defaultValue: defaultOpen,
    onChange: onOpenChange
  });
  const childDisabled =
    childProps.disabled === true ||
    childProps['aria-disabled'] === true ||
    childProps['aria-disabled'] === 'true';
  const isDisabled = disabled || childDisabled;
  const resolvedOpen = currentOpen && !disabled && !childDisabled;
  const { refs, floatingStyles } = useFloating({
    open: resolvedOpen,
    onOpenChange: setOpen,
    placement,
    strategy: 'fixed',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate
  });
  const setReference = refs.setReference;
  const mergedRef = useCallback(
    (element: Element | null) => {
      triggerRef.current = element;
      assignRef(childRef, element);
      setReference(element);
    },
    [childRef, setReference]
  );

  useEffect(() => {
    if (disabled && currentOpen) setOpen(false);
  }, [currentOpen, disabled, setOpen]);

  useEffect(() => {
    if (!resolvedOpen) return;
    cancelRef.current?.focus();
    return () => {
      const trigger = triggerRef.current;
      if (trigger?.isConnected) (trigger as HTMLElement).focus();
    };
  }, [resolvedOpen]);

  useEffect(() => {
    if (!resolvedOpen) return;

    function handleOutsidePointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
    }

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [resolvedOpen, setOpen]);

  function handleClick(event: MouseEvent<Element>) {
    childProps.onClick?.(event);
    if (event.defaultPrevented) return;
    if (isDisabled) {
      event.preventDefault();
      return;
    }
    setOpen(!currentOpen);
  }

  function handleKeyDown(event: KeyboardEvent<Element>) {
    childProps.onKeyDown?.(event);
    if (event.defaultPrevented || !resolvedOpen || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
  }

  async function handleConfirm() {
    if (!onConfirm || confirmingRef.current) return;
    confirmingRef.current = true;
    setConfirming(true);

    try {
      const result = onConfirm();
      if (result) await result;
    } catch (error) {
      confirmingRef.current = false;
      setConfirming(false);
      setOpen(false);
      onConfirmError?.(error);
      return;
    }

    confirmingRef.current = false;
    setConfirming(false);
    setOpen(false);
  }

  function handleCancel() {
    setOpen(false);
    onCancel?.();
  }

  const nativeDisabledProps =
    typeof child.type === 'string' && child.type === 'button'
      ? { disabled: isDisabled }
      : 'disabled' in childProps
        ? { disabled: isDisabled }
        : {};

  return (
    <>
      {cloneElement(child, {
        ...childProps,
        ...nativeDisabledProps,
        ref: mergedRef,
        onClick: handleClick,
        onKeyDown: handleKeyDown,
        'aria-haspopup': 'dialog',
        'aria-expanded': resolvedOpen,
        'aria-controls': resolvedOpen ? id : undefined,
        'aria-disabled': isDisabled || undefined
      })}
      {resolvedOpen && (
        <Portal>
          <div
            ref={(element) => {
              popupRef.current = element;
              refs.setFloating(element);
            }}
            id={id}
            className={cx('ui-popconfirm', 'ui-popover', className)}
            role="dialog"
            aria-modal={false}
            aria-labelledby={titleId}
            aria-describedby={description !== undefined && description !== null ? descriptionId : undefined}
            style={floatingStyles}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            }}
          >
            <div className="ui-popconfirm__warning" aria-hidden="true">
              <CircleAlert size={18} />
            </div>
            <div className="ui-popconfirm__content">
              <h2 id={titleId} className="ui-popconfirm__title">
                {title}
              </h2>
              {description !== undefined && description !== null && (
                <p id={descriptionId} className="ui-popconfirm__description">
                  {description}
                </p>
              )}
              <footer className="ui-popconfirm__footer">
                <UiButton
                  ref={cancelRef}
                  variant="secondary"
                  size="small"
                  disabled={confirming}
                  onClick={handleCancel}
                >
                  {cancelText}
                </UiButton>
                <UiButton
                  variant={okVariant}
                  size="small"
                  loading={confirming}
                  onClick={handleConfirm}
                >
                  {okText}
                </UiButton>
              </footer>
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}

export default UiPopconfirm;
