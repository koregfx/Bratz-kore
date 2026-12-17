export function providerNews(name: string, xml: string) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror") || !["rss", "feed"].includes(doc.documentElement.localName))
    throw Error("Canal no disponible");
  const rows: string[] = [];
  for (const entry of doc.querySelectorAll("channel > item, feed > entry")) {
    const child = (tag: string) => Array.from(entry.children).find(node => node.localName === tag);
    const title = child("title")?.textContent?.replace(/[|\s]+/g, " ").trim();
    const link = child("link");
    const url = link?.getAttribute("href") || link?.textContent?.trim();
    if (!title || !url || !/^https:\/\//.test(url) || /[|\s]/.test(url)) continue;
    const brand = name === "Bratz" ? "Bratz" : name === "Mattel Creations" ? "Monster High"
      : /\bbratz\b/i.test(title) ? "Bratz" : /monster high/i.test(title) ? "Monster High" : "";
    if (!brand || (name !== "YouLoveIt" && !/\bdolls?\b/i.test(title))) continue;
    rows.push([title, brand, "", url].join("|"));
  }
  return rows;
}
