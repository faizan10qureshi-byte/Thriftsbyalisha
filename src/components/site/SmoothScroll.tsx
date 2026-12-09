import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ReactLenis, useLenis } from "lenis/react";
import "lenis/dist/lenis.css";
import { useEffect } from "react";

gsap.registerPlugin(ScrollTrigger);

/** Smooth wheel scrolling for the storefront, driven by GSAP so scroll animations stay in step.
 *  Lenis switches itself off for people who ask for reduced motion. */
export function SmoothScroll() {
  return (
    <>
      <ReactLenis root options={{ autoRaf: false, allowNestedScroll: true, stopInertiaOnNavigate: true }} />
      <Ticker />
    </>
  );
}

function Ticker() {
  const lenis = useLenis();
  useEffect(() => {
    if (!lenis) return;
    const tick = (time: number) => lenis.raf(time * 1000);
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => {
      lenis.off("scroll", ScrollTrigger.update);
      gsap.ticker.remove(tick);
      gsap.ticker.lagSmoothing(500, 33);
    };
  }, [lenis]);
  return null;
}
