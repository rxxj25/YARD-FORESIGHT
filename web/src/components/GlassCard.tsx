import { ReactNode, useRef } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";

/** Frosted glass panel: 3D tilt toward the cursor, moving glare, rotating border highlight, optional idle float. */
export default function GlassCard({
  children, className = "", light = false, float = false, floatDelay = 0, tilt = 7, sheen = true, as = "div", href,
}: {
  children: ReactNode; className?: string; light?: boolean; float?: boolean; floatDelay?: number;
  tilt?: number; sheen?: boolean; as?: "div" | "a"; href?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const px = useMotionValue(0.5), py = useMotionValue(0.5);
  const rx = useSpring(useTransform(py, [0, 1], [tilt, -tilt]), { stiffness: 220, damping: 20 });
  const ry = useSpring(useTransform(px, [0, 1], [-tilt, tilt]), { stiffness: 220, damping: 20 });

  const move = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    px.set(x); py.set(y);
    ref.current!.style.setProperty("--mx", `${x * 100}%`);
    ref.current!.style.setProperty("--my", `${y * 100}%`);
  };
  const leave = () => { px.set(0.5); py.set(0.5); };

  const Comp: any = as === "a" ? motion.a : motion.div;
  return (
    <div style={{ perspective: 900 }} className={float ? "[animation:float-y_6s_ease-in-out_infinite]" : ""}>
      <Comp
        ref={ref} href={href} onMouseMove={move} onMouseLeave={leave}
        style={{ rotateX: rx, rotateY: ry, transformStyle: "preserve-3d", animationDelay: `${floatDelay}s` }}
        whileHover={{ scale: 1.015 }} transition={{ type: "spring", stiffness: 260, damping: 22 }}
        className={`glass ${light ? "glass-light" : ""} ${className}`}
      >
        {sheen && <span className="glass-sheen" />}
        {children}
      </Comp>
    </div>
  );
}
