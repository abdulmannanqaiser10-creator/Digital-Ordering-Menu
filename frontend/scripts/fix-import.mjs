import fs from "fs";
const p = new URL("../src/app/globals.css", import.meta.url);
let s = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
s = s.replace(/\n@import "\.\/menu-theme\.css";\n/, "\n");
if (!s.includes('@import "./menu-theme.css"')) {
  s = s.replace('@import "tailwindcss";', '@import "tailwindcss";\n@import "./menu-theme.css";');
}
fs.writeFileSync(p, s);
console.log(s.split("\n").slice(0, 4));
