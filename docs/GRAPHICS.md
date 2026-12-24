# Graphics

Everything is made in code from millimetres. Nothing is downloaded except the code itself.

| Effect                    | How it works                                                                                                                                                                         | Cost                                   | Where                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- | --------------------------------- |
| Shapes                    | Outlines are turned on a lathe, joined between loops, or traced from distance fields. Corners become small bevels, because real metal has no sharp edge                              | Once, one part each frame              | `mesh.ts`, `contour.ts`, `parts/` |
| Light                     | A few soft panels, described by direction and size, are worked out inside the shader. Metal shows a reflection of a panel, never of a picture                                        | The largest part of each frame         | `studio-light.ts`                 |
| Brushed metal             | Every point knows the direction of its brushing lines. The highlight is stretched across them. Fine lines come from noise in millimetres and fade out when they are too small to see | Mostly for each corner, not each pixel | `materials.ts` `MetalMaterial`    |
| Polished metal            | Mirror reflection of the panels, for each pixel                                                                                                                                      | Small areas only                       | `MetalMaterial`                   |
| Sunray dial               | The same idea with lines that run out from the centre, on a fine round mesh                                                                                                          | Low                                    | `DialMaterial`                    |
| Guilloché, grain, enamel  | Patterns worked out for each pixel from the position in millimetres                                                                                                                  | Low                                    | `DialMaterial`                    |
| Shadows on the dial       | The hands and markers are simple shapes, so their soft shadow is calculated. There is no shadow map, which also means no flicker                                                     | A short loop for each dial pixel       | `DialShadows`                     |
| Sapphire                  | Only adds its reflections on top of what is behind it                                                                                                                                | Low                                    | `CrystalMaterial`                 |
| Leather, canvas, stitches | Small textures drawn at the start, lit on a strap that follows a curve                                                                                                               | Low                                    | `StrapMaterial`, `textures.ts`    |
| Engraving                 | The text is drawn into a texture and shaded as a cut, dark above and bright below                                                                                                    | One texture                            | `engravedShade`                   |
| Hairspring                | Twisted in the shader with the balance wheel                                                                                                                                         | Very low                               | `springTwist`                     |

## Opening

`assembly.ts` lists every part with its order, direction and distance. The timeline is calculated from this list. A test opens every kind of configuration and checks that no two parts pass through each other. Scrolling sets one number from 0 to 1, forwards or backwards.

## The movement

Tooth counts give the speed of every wheel, and a test compares them with the hands. The balance swings five times a second, and the escape wheel moves only while the pallet lets it. Simplified on purpose: teeth have round tops, the mainspring always pulls equally, winding and setting are left out, and the balance follows a pure sine.

## Tiers

|                  | High           | Medium       | Low                   | Still                              |
| ---------------- | -------------- | ------------ | --------------------- | ---------------------------------- |
| For              | Graphics cards | Most laptops | Phones, old computers | No WebGL, or by choice             |
| Pixel ratio      | 1 to 2         | 0.85 to 1.5  | 0.7 to 1              | none                               |
| Meshes and noise | Finest         | Fine         | Fewer corners         | A drawing with the same dimensions |

The first tier is a guess from the hardware (`stage/tiers.ts`). While something moves, the canvas compares groups of 30 frames with the goal and changes the pixel ratio. If the lowest ratio is still too slow, it goes down one tier and says so. A lost graphics context is drawn again, twice at most, then the next tier is used.

## Drawing only when needed

A still watch draws five frames a second, for the seconds hand. A hidden tab draws none. Movement, turning and changes run at the speed of the screen.
