import { useEffect } from "react";

/**
 * Reloads a page the browser restores with Back or Forward. The restored copy would still show
 * a signed-out visitor's details, or a form stuck on "Logging in…".
 */
export function useReloadOnReturn(): void {
  useEffect(() => {
    const reload = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", reload);
    return () => window.removeEventListener("pageshow", reload);
  }, []);
}
