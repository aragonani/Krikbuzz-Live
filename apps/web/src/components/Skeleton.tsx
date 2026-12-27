import type { CSSProperties } from "react";
import styles from "./Skeleton.module.css";

type SkeletonProps = {
  width?: string | number;
  height?: string | number;
  shape?: "rect" | "circle" | "pill";
  className?: string;
  style?: CSSProperties;
};

export function Skeleton({ width = "100%", height = 14, shape = "rect", className, style }: SkeletonProps) {
  const shapeClass = shape === "circle" ? styles.circle : shape === "pill" ? styles.pill : "";
  return (
    <span
      aria-hidden="true"
      className={[styles.shimmer, shapeClass, className].filter(Boolean).join(" ")}
      style={{ width, height, ...style }}
    />
  );
}

export { styles as skeletonStyles };
