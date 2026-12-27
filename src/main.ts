import { startGame } from './game.ts'
import teamabledLogoUrl from './ui/teamabled-logo.svg'

const DISPLAY_FONT = '"Bagel Fat One"'

const loadImage = async (url: string): Promise<HTMLImageElement> => {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

const pageOptions = new URLSearchParams(location.search)
const level = pageOptions.get('level')
const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas')!

// A phone can take the GPU away from a page in the background. Everything drawn so far is lost with
// it, so once the GPU is back the page starts over instead of staying black.
canvas.addEventListener('webglcontextlost', (event) => event.preventDefault())
canvas.addEventListener('webglcontextrestored', () => location.reload())

try {
  // The numbers on the road and the sponsor's board are painted once, so the fonts must be there
  const [sponsorLogo] = await Promise.all([
    loadImage(teamabledLogoUrl),
    document.fonts.load(`88px ${DISPLAY_FONT}`),
    document.fonts.load('650 50px "Instrument Sans Variable"'),
  ])
  startGame({
    canvas,
    sponsorLogo,
    displayFont: DISPLAY_FONT,
    onlyLevel: level === null ? null : Math.max(1, Math.floor(Number(level)) || 1),
    isAutoplay: pageOptions.has('autoplay'),
  })
} catch (error: unknown) {
  console.error(error)
  document.body.dataset.phase = 'unsupported'
}
