/** Photography lives in web/public/photos (free-licence Unsplash images, credited in the footer).
 *  Drop a file with the same name there to swap any picture. */
const base = import.meta.env.BASE_URL;
export const photo = (n: string) => `${base}photos/${n}`;

export const CREDITS: { file: string; by: string; url: string }[] = [
  { file: "hero.jpg", by: "Elijah Mears", url: "https://unsplash.com/photos/sI2eENXdoBI" },
  { file: "problem.jpg", by: "Mika Baumeister", url: "https://unsplash.com/photos/WqZwkrBuZIE" },
  { file: "data.jpg", by: "Logan Voss", url: "https://unsplash.com/photos/IVG8SDczupk" },
  { file: "algorithm.jpg", by: "Nathan Cima", url: "https://unsplash.com/photos/MHXJ9p64Jw8" },
  { file: "replay.jpg", by: "David Vives", url: "https://unsplash.com/photos/zLcV9nXr2y0" },
  { file: "results.jpg / band2.jpg", by: "Andy Li", url: "https://unsplash.com/photos/CpsTAUPoScw" },
  { file: "deliverables.jpg", by: "Mika Baumeister", url: "https://unsplash.com/photos/sZ1qWPKGwYo" },
  { file: "band.jpg", by: "Dominik Lückmann", url: "https://unsplash.com/photos/SInhLTQouEk" },
  { file: "container textures: red, green, yellow, teal", by: "Tim Hüfner", url: "https://unsplash.com/photos/3dODWyPtrHo" },
  { file: "container texture: blue", by: "Crawford Jolly", url: "https://unsplash.com/photos/JNOeSfzyT6s" },
  { file: "container texture: white", by: "Anya Chernykh", url: "https://unsplash.com/photos/Hf49o0GU3io" },
  { file: "scene/city_wide.jpg (skyline backdrop)", by: "Azeez Abizar", url: "https://unsplash.com/photos/2lbsW0vOfXo" },
  { file: "scene/facade_glass.jpg", by: "Willy the Wizard", url: "https://unsplash.com/photos/aGPToJTERZY" },
  { file: "scene/facade_apt.jpg", by: "Marcus Lenk", url: "https://unsplash.com/photos/B1yRgQ2zAaw" },
  { file: "scene/facade_office.jpg", by: "Andrew Romas", url: "https://unsplash.com/photos/h21d-FoZIDE" },
  { file: "scene/facade_mid.jpg", by: "Pawel Czerwinski", url: "https://unsplash.com/photos/Hxr7HCW7MDE" },
  { file: "scene/facade_metal.jpg", by: "Matthew Jackson", url: "https://unsplash.com/photos/3uVLyTBBTZE" },
  { file: "scene/asphalt.jpg", by: "Ivan Benets", url: "https://unsplash.com/photos/7BWFwjz6NnQ" },
  { file: "scene/concrete.jpg", by: "phil cruz", url: "https://unsplash.com/photos/AehBpEOj6SI" },
];
