// Mascotte « Star » : une pose par onglet et par moment de l'app.
// Une pose dont le dessin n'est pas encore là retombe sur la mascotte de base.
const FILES = {
  base: 'assets/mascot.png',
  gourmand: 'assets/mascot-gourmand.png',
  coach: 'assets/mascot-coach.png',
  champion: 'assets/mascot-champion.png',
  tirelire: 'assets/mascot-tirelire.png',
  pause: 'assets/mascot-pause.png',
  // à venir : selfie (partage), videur (code Budget), pesee (pesée)
};
export const ROUTE_POSE = { journal: 'gourmand', sport: 'coach', progres: 'champion', budget: 'tirelire', profil: 'base' };
export const mascotSrc = pose => FILES[pose] || FILES.base;
export const mascotImg = (pose, cls = '') => `<img class="${cls}" src="${mascotSrc(pose)}" alt="" loading="lazy" decoding="async">`;
// mascotte + petit texte, pour les états vides
export const mascotEmpty = (pose, text, cls = '') =>
  `<div class="mascot-empty ${cls}">${mascotImg(pose)}${text ? `<p>${text}</p>` : ''}</div>`;
