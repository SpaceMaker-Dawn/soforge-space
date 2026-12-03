import {
  autoUpdate,
  flip,
  offset,
  shift,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions
} from '@floating-ui/react';
import type { Placement } from '@floating-ui/react';
import {
  Children,
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useState
} from 'react';
import type { HTMLProps, ReactElement, ReactNode, Ref } from 'react';
import { Portal } from '../utils.js';

export type UiTooltipPlacement = Placement;

export interface UiTooltipProps {
  content: ReactNode;
  placement?: UiTooltipPlacement;
  delay?: number;
  disabled?: boolean;
  children: ReactElement;
}

type TooltipChild = ReactElement<HTMLProps<Element>> & {
  ref?: Ref<Element>;
};

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

function joinIds(...values: Array<string | undefined>) {
  return values.filter(Boolean).join(' ') || undefined;
}

export function UiTooltip({
  content,
  placement = 'top',
  delay = 120,
  disabled = false,
  children
}: UiTooltipProps) {
  const child = Children.only(children) as TooltipChild;
  const childProps = child.props;
  const childRef = child.ref;
  const [open, setOpen] = useState(false);
  const tooltipId = useId();
  const openDelay = Number.isFinite(delay) ? Math.max(0, delay) : 0;

  const { refs, context, x, y, strategy } = useFloating({
    open,
    onOpenChange: setOpen,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip(), shift({ padding: 8 })]
  });
  const hover = useHover(context, {
    enabled: !disabled,
    delay: { open: openDelay, close: 0 },
    move: false
  });
  const focus = useFocus(context, { enabled: !disabled, visibleOnly: false });
  const dismiss = useDismiss(context, { enabled: !disabled });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    hover,
    focus,
    dismiss
  ]);
  const setReference = refs.setReference;
  const mergedRef = useCallback(
    (node: Element | null) => {
      assignRef(childRef, node);
      setReference(node);
    },
    [childRef, setReference]
  );

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const referenceProps = getReferenceProps({
    ...childProps,
    'aria-describedby': joinIds(
      childProps['aria-describedby'],
      open && !disabled ? tooltipId : undefined
    )
  }) as HTMLProps<Element>;
  const floatingProps = getFloatingProps() as HTMLProps<HTMLDivElement>;

  return (
    <>
      {cloneElement(child, { ...referenceProps, ref: mergedRef })}
      {open && !disabled && (
        <Portal>
          <div
            {...floatingProps}
            ref={refs.setFloating}
            id={tooltipId}
            role="tooltip"
            className="ui-tooltip"
            style={{ position: strategy, top: y ?? 0, left: x ?? 0 }}
          >
            {content}
          </div>
        </Portal>
      )}
    </>
  );
}
