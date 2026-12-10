"use client";

import { useEffect, useRef } from "react";
import { startThorns } from "@/utils/thorns";

export default function ThornsBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    return startThorns(canvasRef.current);
  }, []);

  return (
    <div
      className="w-lvw h-lvh fixed z-[-1000] bg-linear-to-b via-30% from-(--bg-from) via-(--bg-via) to-(--bg-to)"
      aria-hidden
    >
      <div className="absolute inset-0 bg-gray-950/40" />
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
      <div className="grain absolute inset-0" />
    </div>
  );
}
