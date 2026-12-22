# Art direction: the lit scale model

MiniEmpireOS looks like an architectural scale model catching the late-afternoon sun: handmade, warm, lived in. The dashboard is the same studio's night desk. The two views share the same department colors and the same characters.

## Office

**Composition.** Orthographic isometric camera (45° rotation, about 35° tilt). The office is a cutaway model standing on a platform with soft edges: the two back walls are full height, the front edges are low. It is surrounded not by empty space but by a softly fading ground that fits the theme. At first glance the whole office fits the frame with little empty space.

**Form.** Thick, simple volumes with rounded edges. A correct silhouette over fine detail. No piece of furniture is left as a bare box: a desk has legs, a drawer, a cable and things on top.

**Material.** Matte, with the feel of clay and painted wood. Glass has a very light reflection and an outlined edge. There is no glossy plastic.

**Palette.** Floor in honey oak `#C8955C`, `#B98450`, `#D6A66E` (varying plank by plank). Wall cream `#F3E9DC`, lower wainscot sage `#8FA693`. Dark wood walnut `#5E4130`. Accents terracotta `#C8643C`, teal `#1F6F78`, mustard `#E2A93B`. Plants `#4F8A5B`, `#79A96A`. Pure white, pure black and neon are not used. Each department's carpet and sign carry its own color (`company/organization.json`).

**Light.** Day: low, warm sun from the west (`#FFE2B8`), long soft shadows, blue sky fill (`#BFD6EA`); window light falls on the floor. Night: a dark navy ambient, with warm pools of light from desk lamps and screens. The night scene is intimate rather than dark, and the characters stay readable. Ambient occlusion (AO) is visible where furniture touches the floor; objects do not look like they float.

**Spaces.** The owner's office, the management/operations center (wall display), product, design studio, engineering, AI and data, research lab, marketing and sales, finance, quality, two glass-walled meeting rooms, the boardroom, a coffee and rest area, and a library. Each space has one object recognizable at a glance: a microscope and a sample rack in the lab, an easel and a color swatch book in the studio, a wall shelf with a ladder in the library, an espresso machine in the coffee area.

## Characters

Proportion is about 2.6 heads tall. A large round head, a short body, cylindrical arms, prominent hands and shoes. The face is simple: two dark oval eyes, brows, a small nose bump, a short mouth line. Identity comes from hair volume, clothing cut, accessories and desk items (`look` in `organization.json`). Twenty characters must be distinguishable by silhouette.

Movement has weight: hips sway while walking and the arms swing in opposite phase; they breathe while standing; when sitting they first turn and then settle. There are no jumps between states; transitions last at least 200 ms.

## What events look like in the office

| State or event | Appearance |
|---|---|
| `coding`, `planning`, `terminal` | Types at their desk; moving lines on the screen |
| `reading`, `research` | Leans forward at their desk, uses the mouse; a document or map on the screen |
| `message.sent` | A curved light trail and an envelope from sender to recipient; a short speech bubble |
| `delegating` | A task card flies from the lead to the agent concerned |
| `task.status: done` | Small confetti and a check badge at the desk |
| `task.reviewed: revise` | An orange card returning from the reviewer to the assignee |
| Meeting | Participants walk to the room and sit; a bubble in the stance color above the speaker |
| `waiting` or a question to the owner | An amber notification above the agent and in the owner's office |
| Not working | At a rest, coffee or library spot; the label is faded |

A waiting character drinking coffee or sitting is ambient behavior and does not look like work: keyboard, screen and message effects are triggered only by events.

## Graphics budget

Target machine: Intel UHD (13th-generation i5), 1920x1200. Target 60 frames at medium settings, 45 at the lowest. At most 150 draw calls and 400 thousand triangles. Static geometry is merged into a single material and ambient occlusion is precomputed. One `SkinnedMesh` per character. Real-time lights: one sun and one sky fill; other lights are baked or imitated.

## Dashboard

The dark theme is the main theme: ink tones `#0F1115`, `#151820`, `#1C202A`; low-contrast lines, a single accent color, mustard `#E8A33D`. Department colors are used only for identity and in charts. Text is Inter, numbers are tabular-width; code is JetBrains Mono. Spacing is on a 4 px grid, corner radii 6 and 10 px. Density is close to Linear: no card inside a card, no unnecessary frames, no decorative gradients or glows. Motion lasts between 120 and 200 ms and respects `prefers-reduced-motion`.
