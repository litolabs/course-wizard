// Dan's three signature looks. The colours and type live in student.css.
export const LOOKS = { studio: ["Studio", "White, clean and simple"], forest: ["Forest", "Deep green with a soft book feel"], berry: ["Berry", "Wine, lilac and coral"] };
const FONTS = { forest: "family=Cinzel:wght@500&family=Cormorant+Garamond:wght@400;500;600&family=Inter:wght@400;500;600;700", berry: "family=DM+Serif+Display&family=Figtree:wght@400;500;600;700" };
export function fonts(look) { if (!FONTS[look] || document.getElementById("font-" + look)) return; const l = document.createElement("link"); l.id = "font-" + look; l.rel = "stylesheet"; l.href = `https://fonts.googleapis.com/css2?${FONTS[look]}&display=swap`; document.head.append(l); }
