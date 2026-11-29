"use client";
import { useEffect } from "react";

export function confirmStudioNavigation() {
  return (
    !document.querySelector('[data-reception-dirty="true"]') ||
    window.confirm("Bạn có thay đổi chưa lưu. Rời trang này?")
  );
}

export function useStudioUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const marker = document.createElement("span");
    marker.hidden = true;
    marker.dataset.receptionDirty = "true";
    document.body.append(marker);
    const unload = (event: BeforeUnloadEvent) => event.preventDefault();
    const click = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (
        link instanceof HTMLAnchorElement &&
        link.target !== "_blank" &&
        link.href !== window.location.href &&
        !confirmStudioNavigation()
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    return () => {
      marker.remove();
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", click, true);
    };
  }, [dirty]);
}
