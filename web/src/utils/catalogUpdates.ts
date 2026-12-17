type Identity = { title: string; brand?: string; year?: number | null };
const normalize = (value = "") => value.normalize("NFD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export function reviewUpdates(input: string, catalog: Identity[]) {
  if (!input.trim() || input.length > 500000) throw Error("Introduce datos de hasta 500 000 caracteres.");
  const lines = input.split(/\r?\n/).filter(line => line.trim());
  if (lines.length > 500) throw Error("Revisa hasta 500 filas por lote.");
  const known = new Map<string, Identity[]>();
  function add(item: Identity) {
    const key = normalize(item.title);
    const group = known.get(key) ?? [];
    group.push(item);
    known.set(key, group);
  }
  catalog.forEach(add);
  return lines.map(line => {
    const [title, brand = "", date = "", url = "", ...extra] =
      line.split(line.includes("\t") ? "\t" : "|").map(field => field.trim());
    const year = date ? Number(date) : null;
    let reason = "";
    if (!normalize(title) || !normalize(brand) || extra.length || title.length > 200 || brand.length > 100)
      reason = "Revisa nombre, marca y columnas";
    else if (date && !/^(19|20)\d{2}$/.test(date)) reason = "Año incorrecto";
    else if (url && (!/^https:\/\//i.test(url) || !URL.canParse(url) || url.length > 1500))
      reason = "Enlace HTTPS incorrecto";
    const matches = known.get(normalize(title)) ?? [];
    const duplicate = !reason && matches.some(item =>
      (!item.brand || normalize(item.brand) === normalize(brand)) && (!year || !item.year || item.year === year));
    if (!reason && !duplicate) add({ title, brand, year });
    return { title, brand, year, url, reason, duplicate };
  });
}
