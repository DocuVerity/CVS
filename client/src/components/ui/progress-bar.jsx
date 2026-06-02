import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export function ProgressWithLabel({
  value,
  label,
  delay = 0,
  duration = 500,
  colorFrom = "from-blue-500",
  colorTo = "to-blue-600",
  className = "",
}) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setProgress(value);
    }, delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return (
    <div
      className={cn(
        "w-full space-y-2 p-3 rounded-xl shadow-sm bg-white border border-gray-200",
        className
      )}
    >
      {label && (
        <div className="flex justify-between items-center">
          <span className="text-xs font-semibold text-gray-700 leading-tight">
            {label}
          </span>
          <span className="text-xs font-bold text-gray-600">{progress}%</span>
        </div>
      )}

      <div className="relative w-full h-3 bg-gray-100 rounded-full overflow-hidden">
        <div
          className={cn(
            "h-full bg-gradient-to-r rounded-full shadow-sm transition-all ease-out",
            colorFrom,
            colorTo
          )}
          style={{
            width: `${progress}%`,
            transitionDuration: `${duration}ms`,
          }}
        />
      </div>
    </div>
  );
}