import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { agendaEvents, agendaArchive } from '../data/agenda.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceDirectory = path.join(root, 'AGENDA');
const outputDirectory = path.join(root, 'public', 'images', 'agenda');
const sourceFiles = await readdir(sourceDirectory, { withFileTypes: true });
const imageFiles = sourceFiles
  .filter((entry) => entry.isFile() && /\.(jpe?g|jfif|png|webp|avif)$/i.test(entry.name))
  .map((entry) => entry.name)
  .sort((a, b) => a.localeCompare(b, 'es'));
const pendingFilename = imageFiles.find((filename) => normalizeName(filename) === 'fotografia pendiente');

function normalizeName(value) {
  return value
    .replace(/\.[^.]+$/, '')
    .replace(/(?:[_ -](?:\d+|copia))$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
    .replace(/[-_]+/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function slug(value) {
  return normalizeName(value).replace(/\s+/g, '-');
}

function imageOrder(name) {
  const match = name.match(/(?:[_ -](\d+))\.[^.]+$/i);
  return match ? Number(match[1]) : 0;
}

const eventsByName = new Map();
const allEvents = [...agendaEvents, ...agendaArchive];
for (const event of allEvents) {
  const key = normalizeName(event.title);
  const matches = eventsByName.get(key) || [];
  matches.push(event);
  eventsByName.set(key, matches);
}

const imagesByEvent = new Map();
const archivedImagesByEvent = new Map();
const ambiguousFiles = [];
const unassignedFiles = [];
const duplicateFiles = [];
const manualReview = [];
const manualAssociations = [];
const manualImageAssignments = new Map([
  ['XVII Ruta de la Tapa.jfif', 'arjona-2026-ruta-tapa']
]);
const altDescriptions = {
  'Fotografía pendiente.jpeg': 'Imagen provisional que indica que el evento todavía no tiene una fotografía específica.',
  'Aproximación al poeta ¿Y si estoy Lorca.jpeg': 'Folleto de la Ruta Literaria Juan Eslava Galán, con una imagen del escritor y libros sobre Arjona.',
  'Café literario con José Antonio Lucero.jpeg': 'Dulces decorados en un cuenco sobre una mesa, junto a un folleto.',
  'Concierto de pop-rock.jpeg': 'Rótulo iluminado de Arjona en una ladera al anochecer.',
  'Ciencia e innovación en ruta.jpeg': 'Escudo decorativo con corona, castillo y la inscripción Senatus Urgavonensis.',
  'El Pacto de Jaén Alhamar y Fernando III.jpeg': 'Primer plano de una escultura de rostro barbado frente a un muro de piedra.',
  'El eco nazarí la Alhambra como inspiración en el mundo.jpeg': 'Sillón de madera tallada con motivos ornamentales y decoración de inspiración nazarí.',
  'Semana de la Música.jpeg': 'Televisor con una imagen de Fiestasantos sobre un rótulo de Arjona.',
  'Taller Paraguas Violeta.jpeg': 'Televisor con una imagen de Fiestasantos sobre un rótulo de Arjona.',
  'Talleres de creación artística.jpeg': 'Bolsas de tela decoradas con ilustraciones coloridas de Arjona.',
  'Fiestasantos 2027.jpeg': 'Figura festiva artesanal de Fiestasantos, con sombrero negro, pañuelo rojo y medalla.',
  'Campaña Fidelidad entrega de flores de Pascua.jpeg': 'Primer plano de flores rojas de la fotografía asociada a la Campaña Fidelidad de Arjona.',
  'El Toro de Caña.jpeg': 'Figura de El Toro de Caña, con máscara de tela, cañas y cencerros.',
  'Olivar, cultura y tradición.jpeg': 'Instalación de ramas de olivo en mosaico junto a una mesa de productos y un cartel de degustación.',
  'Patrimonio artístico-religioso de Arjona.jpeg': 'Fachada de piedra de una iglesia con portada arqueada y puertas de madera.',
  'XVII Ruta de la Tapa.jfif': 'Cartel de la Ruta de la Tapa de Arjona con platos ilustrados y lista de establecimientos participantes.'
};
manualReview.push('La imagen «Aproximación al poeta ¿Y si estoy Lorca.jpeg» muestra un folleto de la Ruta Literaria Juan Eslava Galán, no una referencia visual clara a la charla sobre Lorca. Se conserva la asignación por nombre, pero conviene confirmar que el archivo es el previsto.');
manualReview.push('La imagen «Café literario con José Antonio Lucero.jpeg» muestra dulces y un folleto, sin identificar visualmente al escritor ni el encuentro. Se conserva la asignación por nombre; confirmar que el archivo es el previsto.');
manualReview.push('«Ciencia e innovación en ruta.jpeg» muestra un escudo de la Lira Urgavonense y no una actividad científica. Revisar si se guardó con el nombre correcto.');
manualReview.push('«Semana de la Música.jpeg» y «Taller Paraguas Violeta.jpeg» son archivos idénticos y muestran una pantalla con una imagen de Fiestasantos. Revisar ambos nombres y sus imágenes antes de sustituirlos.');
const hashes = new Map();
for (const filename of imageFiles) {
  const digest = createHash('sha256').update(await readFile(path.join(sourceDirectory, filename))).digest('hex');
  const previous = hashes.get(digest) || [];
  previous.push(filename);
  hashes.set(digest, previous);
}

if (!pendingFilename) {
  throw new Error('Falta AGENDA/Fotografía pendiente.jpeg para cubrir eventos nuevos sin fotografía.');
}
for (const filenames of hashes.values()) {
  if (filenames.length > 1) duplicateFiles.push(filenames);
}
for (const filename of imageFiles) {
  const manualEventId = manualImageAssignments.get(filename);
  const candidates = manualEventId
    ? allEvents.filter((event) => event.id === manualEventId)
    : eventsByName.get(normalizeName(filename)) || [];
  if (candidates.length === 0) {
    if (filename !== pendingFilename) unassignedFiles.push(filename);
    continue;
  }
  if (candidates.length > 1) {
    ambiguousFiles.push({ filename, events: candidates.map((event) => event.title) });
    continue;
  }
  const event = candidates[0];
  if (manualEventId) manualAssociations.push({ filename, title: event.title });
  const target = agendaArchive.some((archived) => archived.id === event.id) ? archivedImagesByEvent : imagesByEvent;
  const files = target.get(event.id) || [];
  files.push(filename);
  target.set(event.id, files);
}

await mkdir(outputDirectory, { recursive: true });
const pendingExtension = path.extname(pendingFilename).toLowerCase().replace('.jpeg', '.jpg').replace('.jfif', '.jpg');
await copyFile(path.join(sourceDirectory, pendingFilename), path.join(outputDirectory, `fotografia-pendiente${pendingExtension}`));
const assignments = {};
for (const event of agendaEvents) {
  const filenames = (imagesByEvent.get(event.id) || []).sort((a, b) => imageOrder(a) - imageOrder(b) || a.localeCompare(b, 'es'));
  if (!filenames.length) filenames.push(pendingFilename);
  const images = [];
  for (const [index, filename] of filenames.entries()) {
    const extension = path.extname(filename).toLowerCase().replace('.jpeg', '.jpg').replace('.jfif', '.jpg');
    const outputName = filename === pendingFilename
      ? `fotografia-pendiente${pendingExtension}`
      : `${slug(event.title)}${index ? `-${index + 1}` : ''}${extension}`;
    const originalPath = path.join(sourceDirectory, filename);
    if (filename !== pendingFilename) await copyFile(originalPath, path.join(outputDirectory, outputName));
    images.push({
      src: `images/agenda/${outputName}`,
      width: null,
      height: null,
      alt: altDescriptions[filename] || `Imagen asociada al evento ${event.title} en Arjona.`,
      credit: filename === pendingFilename
        ? 'Fotografía provisional'
        : filename === 'XVII Ruta de la Tapa.jfif'
          ? 'Cartel de la Ruta de la Tapa'
          : 'Juan Martínez Gómez',
      originalName: filename
    });
  }
  assignments[event.id] = images;
}

const assignmentModule = `// Generado por scripts/sync-agenda-images.mjs a partir de AGENDA.\nexport const agendaImageAssignments = ${JSON.stringify(assignments, null, 2)};\n`;
await writeFile(path.join(root, 'data', 'agenda-images.js'), assignmentModule, 'utf8');

const eventsWithOwnPhoto = agendaEvents.filter((event) => imagesByEvent.has(event.id));
const archivedEventsWithOwnPhoto = agendaArchive.filter((event) => archivedImagesByEvent.has(event.id));
const eventsWithPendingPhoto = agendaEvents.filter((event) => assignments[event.id]?.some((image) => image.originalName === pendingFilename));
const unmatchedEvents = agendaEvents.filter((event) => !assignments[event.id]).map((event) => event.title);
const verifiedOn = new Date().toISOString().slice(0, 10);
const report = [
  '# Revisión de fotografías de Agenda',
  '',
  `Última revisión: ${verifiedOn}`,
  `Carpeta revisada: \`AGENDA\` · Archivos de imagen: ${imageFiles.length}`,
  '',
  '## Eventos con fotografía propia',
  ...(eventsWithOwnPhoto.length ? eventsWithOwnPhoto.flatMap((event) => [`- ${event.title}: ${(imagesByEvent.get(event.id) || []).join(', ')}`]) : ['- Ninguno']),
  '',
  '## Fotografías de eventos archivados',
  ...(archivedEventsWithOwnPhoto.length ? archivedEventsWithOwnPhoto.flatMap((event) => [`- ${event.title}: ${(archivedImagesByEvent.get(event.id) || []).join(', ')}`]) : ['- Ninguna']),
  '',
  '## Eventos con fotografía provisional',
  ...(eventsWithPendingPhoto.length ? eventsWithPendingPhoto.map((event) => `- ${event.title}: \`${pendingFilename}\``) : ['- Ninguno']),
  '',
  '## Eventos sin imagen asignada',
  ...(unmatchedEvents.length ? unmatchedEvents.map((title) => `- ${title}`) : ['- Ninguno']),
  '',
  '## Fotografías sin evento',
  ...(unassignedFiles.length ? unassignedFiles.map((name) => `- \`${name}\``) : ['- Ninguna']),
  '',
  '## Coincidencias ambiguas',
  ...(ambiguousFiles.length ? ambiguousFiles.map((item) => `- \`${item.filename}\`: ${item.events.join(', ')}`) : ['- Ninguna']),
  '',
  '## Asociaciones manuales',
  ...(manualAssociations.length ? manualAssociations.map((item) => `- \`${item.filename}\` → ${item.title}`) : ['- Ninguna']),
  '',
  '## Archivos idénticos',
  ...(duplicateFiles.length ? duplicateFiles.map((files) => `- ${files.map((name) => `\`${name}\``).join(' y ')}`) : ['- Ninguno']),
  '',
  '## Revisión manual del contenido',
  ...(manualReview.length ? manualReview.map((item) => `- ${item}`) : ['- Ninguna']),
  '',
  'Las coincidencias usan nombres normalizados y exactos. Las imágenes originales se conservan en \`AGENDA\`.'
].join('\n');
await writeFile(path.join(sourceDirectory, 'INFORME-DE-COINCIDENCIAS.md'), `${report}\n`, 'utf8');

console.log(JSON.stringify({
  sourceImages: imageFiles.length,
  assignedEvents: Object.keys(assignments).length,
  archivedEventsWithPhotos: archivedEventsWithOwnPhoto.map((event) => event.title),
  unmatchedEvents,
  unassignedFiles,
  ambiguousFiles,
  manualAssociations,
  duplicateFiles,
  manualReview
}, null, 2));

