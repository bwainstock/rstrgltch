import { useLayoutEffect, useState, type RefObject } from "react";

/** The largest box with this shape that fits inside an element, kept up to date. */
export function useFitBox(
  areaRef: RefObject<HTMLElement | null>,
  aspect: number,
  margin: number,
): { width: number; height: number } {
  const [area, setArea] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const element = areaRef.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      setArea((current) =>
        current.width === width && current.height === height
          ? current
          : { width, height },
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [areaRef]);

  const availableWidth = Math.max(0, area.width - margin * 2);
  const availableHeight = Math.max(0, area.height - margin * 2);
  const width = Math.floor(Math.min(availableWidth, availableHeight * aspect));
  return { width, height: Math.floor(width / aspect) };
}
