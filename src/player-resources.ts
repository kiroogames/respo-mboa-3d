import { loc, gameLocale } from './i18n.ts'
import { getRespoProgress, levelEnergyBonus } from './respo-level.ts'
/*
 * État central du personnage : énergie, humeur, influence, karma et points Respo.
 * Les bornes sont appliquées ici pour que toutes les actions utilisent les mêmes règles :
 * énergie dans [0, maximum], humeur dans [0, 140], points Respo cumulés (le niveau en est dérivé).
 */

const storageKey = 'mboa-player-resources-v1'
let state = { karma: 0, influence: 0, energy: 100, maxEnergy: 100, ptRespo: 0, mood: 90 }
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
  if (saved && Number.isSafeInteger(saved.maxEnergy) && saved.maxEnergy > 0 && Number.isSafeInteger(saved.energy) && saved.energy >= 0) {
    state = {
      karma: Number.isSafeInteger(saved.karma) ? saved.karma : 0,
      influence: Number.isSafeInteger(saved.influence) && saved.influence >= 0 ? saved.influence : 0,
      energy: saved.energy, maxEnergy: saved.maxEnergy,
      ptRespo: Number.isSafeInteger(saved.ptRespo) && saved.ptRespo >= 0 ? saved.ptRespo : 0,
      mood: Number.isFinite(saved.mood) ? Math.max(0, Math.min(140, saved.mood)) : 90,
    }
  }
} catch { /* Ressources de départ si le stockage est absent ou invalide. */ }

const listeners = new Set<() => void>()
export function onPlayerResourcesChange(listener: () => void) { listeners.add(listener); return () => listeners.delete(listener) }

// Énergie maximale = capacité de base + bonus du niveau Respo.
export function getEnergyMaximum(points = state.ptRespo) {
  return state.maxEnergy + levelEnergyBonus(getRespoProgress(points).level)
}
// Renvoie une copie : les appelants ne doivent pas contourner les validations en modifiant l’état.
export function getPlayerResources() {
  const progress = getRespoProgress(state.ptRespo)
  return { ...state, maxEnergy: getEnergyMaximum(), level: progress.level, respoNext: progress.nextThreshold }
}

function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(state)) } catch { /* La session reste utilisable. */ }
  listeners.forEach(listener => listener())
}
function nonnegativeInteger(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(loc('La valeur doit être un entier positif.'))
}

export function changeKarma(delta: number) {
  if (!Number.isSafeInteger(delta)) throw new RangeError(loc('Variation de karma invalide.'))
  state.karma += delta; save()
}
// L’influence ne descend jamais sous zéro.
export function changeInfluence(delta: number) {
  if (!Number.isSafeInteger(delta)) throw new RangeError(loc('Variation d’influence invalide.'))
  state.influence = Math.max(0, state.influence + delta); save()
}
// Refuse la dépense si l’énergie est insuffisante ; rien n’est débité dans ce cas.
export function spendEnergy(amount: number) {
  nonnegativeInteger(amount)
  if (amount > state.energy) return false
  state.energy -= amount; save()
  return true
}
// Une recharge est limitée à l’énergie manquante ; aucun dépassement du maximum.
export function restoreEnergy(amount: number) {
  nonnegativeInteger(amount)
  state.energy = Math.min(getEnergyMaximum(), state.energy + amount); save()
}
export function changeRespoPoints(delta: number) {
  if (!Number.isSafeInteger(delta)) throw new RangeError(loc('Variation de points Respo invalide.'))
  state.ptRespo = Math.max(0, state.ptRespo + delta); save()
}
export function changeMood(delta: number) {
  if (!Number.isFinite(delta)) throw new RangeError(loc('Variation d’humeur invalide.'))
  state.mood = Math.max(0, Math.min(140, state.mood + delta)); save()
}
// Sept paliers repris de l’interface Unity (UI_HudStat), sur l’échelle [0, 140].
export function getMoodStatus(value = state.mood) {
  const labels = [loc('Déprimé'), loc('Malheureux'), loc('Stressé'), loc('Routine'), loc('Content'), loc('Heureux'), loc('Très heureux')]
  return labels[Math.max(0, [20, 40, 60, 80, 100, 120, 140].findIndex(limit => value <= limit))]!
}

// Affichage texte brut des ressources dans le HUD.
const format = new Intl.NumberFormat(gameLocale, { maximumFractionDigits: 0 })
export function mountPlayerResources(element: HTMLElement) {
  const update = () => {
    const resources = getPlayerResources(), progress = getRespoProgress(resources.ptRespo)
    element.querySelector('#energy-amount')!.textContent = `${format.format(resources.energy)} / ${format.format(resources.maxEnergy)}`
    element.querySelector('#mood-amount')!.textContent = `${format.format(resources.mood)} (${getMoodStatus(resources.mood)})`
    element.querySelector('#influence-amount')!.textContent = format.format(resources.influence)
    element.querySelector('#respo-amount')!.textContent = progress.nextThreshold === null
      ? loc('Niv. {0} · {1} pts', progress.level, format.format(resources.ptRespo))
      : loc('Niv. {0} · {1} / {2} pts', progress.level, format.format(resources.ptRespo), format.format(progress.nextThreshold))
  }
  listeners.add(update)
  update()
  return () => listeners.delete(update)
}
