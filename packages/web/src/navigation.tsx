// Links inside the app: a plain click swaps the page without loading it again.
import type { ReportLinkProps } from "@quietwinners/renderer/report/ui";
import { createContext, useContext, type MouseEvent } from "react";

export type Navigate = (href: string) => void;

const NavigateContext = createContext<Navigate>((href) => window.location.assign(href));

export const NavigateProvider = NavigateContext.Provider;

/** Whether a click opens the link right here, rather than in a new tab or window. */
export function opensHere(event: MouseEvent): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

export function AppLink({ to, prefetch: _prefetch, onClick, ...rest }: ReportLinkProps) {
  const navigate = useContext(NavigateContext);
  return (
    <a
      href={to}
      {...rest}
      onClick={(event) => {
        onClick?.(event);
        if (!opensHere(event)) return;
        event.preventDefault();
        navigate(to);
      }}
    />
  );
}
