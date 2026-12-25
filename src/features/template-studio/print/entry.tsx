"use client";

import dynamic from "next/dynamic";

// The editor draws on canvas and measures fonts, so it only runs in the browser.
export const PrintStudio = dynamic(() => import("./studio").then((module) => module.PrintStudio), {
  ssr: false,
});
