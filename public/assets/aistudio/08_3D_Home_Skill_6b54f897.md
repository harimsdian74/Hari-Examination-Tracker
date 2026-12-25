# Skill: Futuristic 3D Home Page

Use this whenever editing the Home page. It replaces the Home parts of 04_UI_UX. Change only the Home page and the 3D setting. Do not change login, ticks, data or other screens.

## Stack
React Three Fiber, Drei, Three.js, @react-three/postprocessing (light bloom), GSAP ScrollTrigger, Lenis (smooth scroll). One fixed, full-screen canvas behind the page; HTML scrolls over it.

## Scroll story (top to bottom)
1. **Hero:** countdown cards floating in 3D over a deep-space star field with nebula glow. **No globe here.** Cards tilt with touch or mouse.
2. **Today's plan:** glass cards fly in from depth; camera moves forward through the stars.
3. **Subjects:** six glass cards in a curved 3D carousel, each with a progress ring.
4. **Exam timetable:** a glowing 3D timeline; each exam lights up as it reaches the middle.
5. **Finale:** the Earth rises, scales up and turns into view, with overall and per-subject percentages.

## Jelly scroll
Read scroll velocity. Stretch and bend the sections and background with it (skew up to 4 degrees, scaleY up to 1.04, a wave in the background shader), then spring back with an elastic ease. Keep text readable. No jelly when scrolling stops.

## Earth (textures in /public/textures)
- Sphere, 128 segments: day map, normal map, specular map for shiny oceans.
- Night lights (emissive) on the dark side, using the sun direction.
- Separate transparent cloud sphere rotating a little faster.
- Blue atmosphere glow (fresnel shader), two thin orbit rings with small satellites, stars.
- Slow spin; drag horizontally to rotate, while vertical swipes still scroll.

## Progress reveal
p = ticked questions / all questions (book-back + additional) in the Main copies of subjects that have questions. Maths is excluded until added.
- The surface and clouds are drawn only for longitude 0 to p × 360 degrees (discard the rest in the shader).
- The unfinished wedge is a clean cutaway showing four labelled layers: crust, mantle, outer core, glowing inner core. Add flat cut faces so it never looks hollow.
- p = 0: a thin crust edge with the inside fully visible. p = 0.5: half Earth, half inside. p = 1: complete Earth with a celebration glow.
- Animate from 0 to p when the finale appears, and update when a tick changes. Show the number, for example "50% complete: 961 of 1922".

## Performance and control
- Lazy-load the 3D. Pixel ratio max 1.5 (phones) / 2 (computers). Pause when the tab is hidden.
- Weak device: 64 segments, no bloom, fewer stars.
- Settings switch "3D and motion": off means no canvas, no jelly, normal scrolling, and a simple progress ring. Follow "reduce motion" by default.
- Show a loading animation until textures are ready. No console errors.

## Test
Android phone and laptop: smooth scrolling, p = 0, 50 and 100 look correct, switch off works.
