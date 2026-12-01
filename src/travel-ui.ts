import { loc, gameLocale } from './i18n.ts'
/*
 * Menu de déplacement : choix du transport vers un lieu.
 * Le trafic du devis est figé jusqu’au choix ; argent, énergie, humeur et temps sont débités une seule fois,
 * avant l’animation du trajet (la fin de l’animation ne débite rien).
 */
import { getMoneyBalance, spendMoney } from './currency'
import { getPlayerResources, spendEnergy, changeMood } from './player-resources'
import { advanceGameTime } from './game-clock'
import { createTravelRoute, quoteTravel, travelModes } from './travel'
import type { TravelMode, TravelPoint } from './travel'
import { getTrafficConditions } from './traffic-conditions'
import type { TrafficConditions } from './traffic-conditions'

type Place = { key: string; label: string; position: TravelPoint }
export function mountTravel(options: {
  origin: () => Place
  place: (key: string) => Place
  depart: (key: string, route: TravelPoint[], mode: TravelMode, minutes: number) => void
}) {
  const dialog = document.createElement('dialog')
  dialog.innerHTML = `<h2 data-place-title></h2><p data-place-origin></p><div data-place-travel></div><p data-place-message role="status"></p><menu><button type="button" data-place-close>${loc('Fermer')}</button></menu>`
  document.body.append(dialog)
  const status = document.createElement('div'); status.className = 'travel-status'; status.hidden = true; status.setAttribute('role', 'status')
  document.body.append(status)
  const choices = dialog.querySelector<HTMLElement>('[data-place-travel]')!, message = dialog.querySelector<HTMLElement>('[data-place-message]')!
  dialog.querySelector('[data-place-close]')!.addEventListener('click', () => dialog.close())
  // busy empêche un nouveau départ ; pending conserve le trajet et le trafic affichés dans le devis.
  let busy = false
  let pending: { key: string; route: TravelPoint[]; traffic: TrafficConditions } | null = null

  function renderChoices() {
    if (!pending) { choices.replaceChildren(); return }
    const resources = getPlayerResources(), money = getMoneyBalance()
    const length = quoteTravel(pending.route, 'walk', pending.traffic).distanceMeters
    choices.innerHTML = `<h3>${loc('Y aller')} · ${length >= 1000 ? loc('{0} km', (length / 1000).toLocaleString(gameLocale, { maximumFractionDigits: 1 })) : `${Math.round(length)} m`} · ${pending.traffic.label}</h3>`
      + travelModes.map(mode => {
        const quote = quoteTravel(pending!.route, mode.id, pending!.traffic)
        const reason = money < quote.money ? loc('Argent insuffisant') : resources.energy < quote.energy ? loc('Énergie insuffisante') : ''
        const mood = quote.mood > 0 ? loc(' · −{0} humeur', quote.mood) : quote.mood < 0 ? loc(' · +{0} humeur', -quote.mood) : ''
        return `<button type="button" data-travel-mode="${mode.id}" ${reason ? 'disabled' : ''}>${mode.label} : ${quote.money} Nkap · ${quote.energy} ${loc('énergie')}${mood} · ${quote.minutes} min${reason ? ` (${reason})` : ''}</button>`
      }).join('<br>')
  }

  choices.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-travel-mode]')
    if (!button || button.disabled || !pending || busy) return
    const mode = button.dataset.travelMode as TravelMode
    const quote = quoteTravel(pending.route, mode, pending.traffic)
    if (getMoneyBalance() < quote.money || getPlayerResources().energy < quote.energy) {
      message.textContent = loc('Les ressources disponibles ont changé. Choisissez un autre mode.'); renderChoices(); return
    }
    busy = true
    spendMoney(quote.money); spendEnergy(quote.energy); if (quote.mood) changeMood(-quote.mood); advanceGameTime(quote.minutes)
    const { key, route } = pending
    pending = null; dialog.close()
    status.textContent = loc('{0} → {1} · {2} min', quote.label, options.place(key).label, quote.minutes); status.hidden = false
    options.depart(key, route, mode, quote.minutes)
  })

  return {
    open(key: string) {
      if (busy) return
      const from = options.origin(), to = options.place(key)
      dialog.querySelector('[data-place-title]')!.textContent = to.label
      dialog.querySelector('[data-place-origin]')!.textContent = from.key === key ? loc('Vous êtes ici.') : loc('Depuis : {0}', from.label)
      message.textContent = ''; pending = null
      if (from.key !== key) {
        try { pending = { key, route: createTravelRoute(from.position, to.position), traffic: getTrafficConditions() } }
        catch (error) { message.textContent = error instanceof Error ? error.message : loc('Trajet indisponible.') }
      }
      renderChoices()
      if (!dialog.open) dialog.showModal()
    },
    // Fin de l’animation : libère seulement le déplacement et affiche l’arrivée.
    arrive(key: string) {
      busy = false
      status.textContent = loc('Arrivée : {0}', options.place(key).label)
      window.setTimeout(() => { if (!busy) status.hidden = true }, 3500)
    },
    isTravelling: () => busy,
  }
}
