// Đồng bộ chế độ sáng/tối và màu chủ đạo trên trang đăng nhập/đăng ký.
const authThemeBtn = document.getElementById("authThemeBtn");

const authPalettes = {
  teal:   { light: "#0D9488", lightDark: "#0F766E", lightSoft: "#CCFBF1", dark: "#5EEAD4", darkDark: "#2DD4BF", darkSoft: "#183B39" },
  blue:   { light: "#3B82F6", lightDark: "#2563EB", lightSoft: "#DBEAFE", dark: "#93C5FD", darkDark: "#60A5FA", darkSoft: "#1E3A5F" },
  purple: { light: "#8B5CF6", lightDark: "#7C3AED", lightSoft: "#EDE9FE", dark: "#C4B5FD", darkDark: "#A78BFA", darkSoft: "#38265F" },
  pink:   { light: "#EC4899", lightDark: "#DB2777", lightSoft: "#FCE7F3", dark: "#F9A8D4", darkDark: "#F472B6", darkSoft: "#54213E" },
  orange: { light: "#F97316", lightDark: "#EA580C", lightSoft: "#FFEDD5", dark: "#FDBA74", darkDark: "#FB923C", darkSoft: "#512D1B" },
  red:    { light: "#EF4444", lightDark: "#DC2626", lightSoft: "#FEE2E2", dark: "#FCA5A5", darkDark: "#F87171", darkSoft: "#512323" },
  green:  { light: "#16A34A", lightDark: "#15803D", lightSoft: "#DCFCE7", dark: "#86EFAC", darkDark: "#4ADE80", darkSoft: "#1C402B" },
  yellow: { light: "#CA8A04", lightDark: "#A16207", lightSoft: "#FEF9C3", dark: "#FDE68A", darkDark: "#FACC15", darkSoft: "#493B19" },
  gray:   { light: "#64748B", lightDark: "#475569", lightSoft: "#E2E8F0", dark: "#CBD5E1", darkDark: "#94A3B8", darkSoft: "#303B4A" },
  white:  { light: "#FFFFFF", lightDark: "#334155", lightSoft: "#F1F5F9", dark: "#FFFFFF", darkDark: "#FFFFFF", darkSoft: "#3F3F46" }
};

function applyAuthPalette() {
  const isDark = document.body.classList.contains("dark");
  let selected = "teal";
  try { selected = localStorage.getItem("chat_palette") || "teal"; } catch (_) {}
  const palette = authPalettes[selected] || authPalettes.teal;
  const primary = isDark ? palette.dark : palette.light;
  const primaryDark = isDark ? palette.darkDark : palette.lightDark;
  const primarySoft = isDark ? palette.darkSoft : palette.lightSoft;
  // A white accent must use dark text on its button; other accents use white text.
  const contrast = selected === "white" ? "#111827" : "#FFFFFF";

  const vars = {
    "--primary": primary,
    "--primary-dark": primaryDark,
    "--primary-soft": primarySoft,
    "--primary-contrast": contrast
  };
  Object.entries(vars).forEach(([name, value]) => {
    document.documentElement.style.setProperty(name, value);
    document.body.style.setProperty(name, value);
  });
  document.body.dataset.palette = selected;
}

try {
  const savedTheme = localStorage.getItem("chat_theme");
  if (savedTheme === "dark") document.body.classList.add("dark");
} catch (_) {}

if (authThemeBtn) {
  authThemeBtn.textContent = document.body.classList.contains("dark") ? "☀️" : "🌙";
  authThemeBtn.addEventListener("click", () => {
    document.body.classList.toggle("dark");
    const darkMode = document.body.classList.contains("dark");
    try { localStorage.setItem("chat_theme", darkMode ? "dark" : "light"); } catch (_) {}
    authThemeBtn.textContent = darkMode ? "☀️" : "🌙";
    applyAuthPalette();
  });
}
applyAuthPalette();
