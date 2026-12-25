# 3D Scroll Animation Plan

## Tools
Three.js with React Three Fiber, and GSAP ScrollTrigger. No Spline or Rive for now.

## Steps (test each one before the next)
| Step | Work | Check |
|---|---|---|
| 1 | Add Home3D.tsx and the five textures; remove the old globe | No errors; Earth at the bottom |
| 2 | Connect real ticked and total counts | 0%, 50% and 100% look correct |
| 3 | Tune section fly-in and jelly | Text stays readable; smooth on Android |
| 4 | Connect the "3D and motion" setting | Off shows no 3D or jelly |
| 5 | Add glow, subject carousel and timetable effects | Page still loads quickly |
| 6 | Add light scroll effects to other pages | Ticking stays quick |

## Prompt for step 1
Add Home3D.tsx to the project and use it for the Home page. Install three, @react-three/fiber, @types/three and gsap in versions that match our React version. Wrap each home section as <section className="s3d"><div>...</div></section>. Pass the real ticked count, total count and the "3D and motion" setting. Textures are in public/textures. Remove the old globe. If the page scrolls inside a container, set it as the ScrollTrigger scroller. Change nothing else, then build and fix any errors.
