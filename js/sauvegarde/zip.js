// Ecriture et lecture d'archives ZIP sans bibliotheque.
// Ecriture : methode « stored » (sans compression ; les photos JPEG ne se compressent pas).
// Lecture : « stored » et « deflate » (l'Android compresse), via le repertoire central,
// car Java ecrit les tailles apres les donnees (descripteur de donnees).

const TABLE_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(octets) {
  let c = 0xffffffff;
  for (let i = 0; i < octets.length; i++) c = TABLE_CRC[(c ^ octets[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const UTF8 = 0x0800; // bit 11 : noms en UTF-8
const DATE_DOS = 0x21; // 1er janvier 1980 : date fixe, l'archive ne depend pas de l'horloge

/** `[{ nom, octets }]` -> archive ZIP. */
export function creerZip(entrees) {
  const enc = new TextEncoder();
  const morceaux = [];
  const central = [];
  let position = 0;
  for (const { nom, octets } of entrees) {
    const n = enc.encode(nom);
    const crc = crc32(octets);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, UTF8, true);
    local.setUint16(8, 0, true);
    local.setUint16(10, 0, true);
    local.setUint16(12, DATE_DOS, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, octets.length, true);
    local.setUint32(22, octets.length, true);
    local.setUint16(26, n.length, true);
    local.setUint16(28, 0, true);
    morceaux.push(new Uint8Array(local.buffer), n, octets);

    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, UTF8, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, 0, true);
    c.setUint16(14, DATE_DOS, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, octets.length, true);
    c.setUint32(24, octets.length, true);
    c.setUint16(28, n.length, true);
    c.setUint32(42, position, true);
    central.push(new Uint8Array(c.buffer), n);
    position += 30 + n.length + octets.length;
  }
  const tailleCentral = central.reduce((s, m) => s + m.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, entrees.length, true);
  fin.setUint16(10, entrees.length, true);
  fin.setUint32(12, tailleCentral, true);
  fin.setUint32(16, position, true);
  return concat([...morceaux, ...central, new Uint8Array(fin.buffer)]);
}

export function concat(parties) {
  const total = parties.reduce((s, p) => s + p.length, 0);
  const sortie = new Uint8Array(total);
  let i = 0;
  for (const p of parties) { sortie.set(p, i); i += p.length; }
  return sortie;
}

async function decompresser(octets) {
  const flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(flux).arrayBuffer());
}

/** Archive ZIP -> Map(nom -> octets). Les dossiers sont ignores. */
export async function lireZip(octets) {
  const o = octets instanceof Uint8Array ? octets : new Uint8Array(octets);
  const v = new DataView(o.buffer, o.byteOffset, o.byteLength);
  let fin = -1;
  for (let i = o.length - 22; i >= Math.max(0, o.length - 22 - 65535); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new Error("Ce fichier n'est pas une archive de sauvegarde lisible.");
  const nombre = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const dec = new TextDecoder();
  const resultat = new Map();
  for (let k = 0; k < nombre; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Archive de sauvegarde abîmée.');
    const methode = v.getUint16(p + 10, true);
    const tailleCompressee = v.getUint32(p + 20, true);
    const longNom = v.getUint16(p + 28, true);
    const longExtra = v.getUint16(p + 30, true);
    const longComm = v.getUint16(p + 32, true);
    const decalage = v.getUint32(p + 42, true);
    const nom = dec.decode(o.subarray(p + 46, p + 46 + longNom));
    p += 46 + longNom + longExtra + longComm;
    if (nom.endsWith('/')) continue;
    const debut = decalage + 30 + v.getUint16(decalage + 26, true) + v.getUint16(decalage + 28, true);
    const donnees = o.subarray(debut, debut + tailleCompressee);
    if (methode === 0) resultat.set(nom, donnees.slice());
    else if (methode === 8) resultat.set(nom, await decompresser(donnees));
    else throw new Error('Archive compressée dans un format non pris en charge.');
  }
  return resultat;
}
