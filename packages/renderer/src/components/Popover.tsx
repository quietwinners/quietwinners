// Accessible PopoverButton (backed by @floating-ui/react and RendererProvider's ScrollContainer)
// and lightweight ChartTip tooltip helper.

import { useState, type ReactNode } from "react";
import {
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from "@floating-ui/react";

import { useRenderer } from "../i18n.js";

export interface PopoverButtonProps {
  trigger: ReactNode;
  label: string;
  children: ReactNode;
  className?: string;
  panelClassName?: string;
}

export function PopoverButton({
  trigger,
  label,
  children,
  className = "",
  panelClassName = "",
}: PopoverButtonProps) {
  const { ScrollContainer } = useRenderer();
  const [open, setOpen] = useState(false);

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: "top",
    middleware: [offset(8), flip(), shift({ padding: 12 })],
    whileElementsMounted: autoUpdate,
  });

  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context);
  const { getReferenceProps, getFloatingProps } = useInteractions([click, dismiss, role]);

  return (
    <span className={`rq-pop-wrap ${className}`.trim()}>
      <button
        type="button"
        ref={refs.setReference}
        className="rq-pop-btn"
        aria-label={label}
        aria-expanded={open}
        {...getReferenceProps()}
      >
        {trigger}
      </button>
      {open ? (
        <div
          ref={refs.setFloating}
          style={floatingStyles}
          className={`rq-pop ${panelClassName}`.trim()}
          {...getFloatingProps()}
        >
          <ScrollContainer axis="y" className="rq-pop-body">
            {children}
          </ScrollContainer>
        </div>
      ) : null}
    </span>
  );
}

export interface ChartTipProps {
  x?: number;
  y?: number;
  visible?: boolean;
  title?: string;
  lines: readonly { label: string; value: string }[];
}

export function ChartTip({ x = 0, y = 0, visible = false, title, lines }: ChartTipProps) {
  if (!visible || lines.length === 0) return null;
  return (
    <div
      className="rq-tip"
      role="status"
      style={{ left: `${x}px`, top: `${y}px` }}
    >
      {title ? <div className="rq-tip-title">{title}</div> : null}
      <dl className="rq-tip-list">
        {lines.map((line, idx) => (
          <div key={idx} className="rq-tip-row">
            <dt>{line.label}</dt>
            <dd>{line.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
