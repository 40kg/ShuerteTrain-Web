import {get, set} from './common.js?v=f1a52162d46f'

const frame = document.querySelector('#frame')
const stage = document.querySelector('#stage')
const mobile = /Android|iPhone|iPad|iPod|Mobile|ShuerteApp/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse) and (hover: none)').matches)
const canTurn = CSS.supports('container-type: size')
const enabled = mobile && canTurn
let landscape = get('landscape', true) !== false
let turn = 0
let ownFullscreen = false

// Keep a single document and the current game alive. Rotate the learning area
// only when the physical viewport and the user's chosen layout disagree.
function fit() {
  const width = frame.clientWidth, height = frame.clientHeight
  turn = !enabled || width === height || landscape === (width > height) ? 0 : landscape ? 1 : -1
  stage.style.width = turn ? height + 'px' : '100%'
  stage.style.height = turn ? width + 'px' : '100%'
  stage.style.transform = turn === 1 ? 'translateX(' + width + 'px) rotate(90deg)'
    : turn === -1 ? 'translateY(' + height + 'px) rotate(-90deg)' : 'none'
}

// Touch coordinates are always reported along the physical screen axes.
export function viewDelta(dx, dy) {
  return turn === 1 ? [dy, -dx] : turn === -1 ? [-dy, dx] : [dx, dy]
}

async function nativeLandscape() {
  if (!screen.orientation?.lock) return
  try {
    if (!document.fullscreenElement && document.fullscreenEnabled) {
      await document.documentElement.requestFullscreen()
      ownFullscreen = true
    }
    if (landscape) await screen.orientation.lock('landscape')
  } catch { /* Browser policy or WebView may only allow the rotated web layout. */ }
  if (!landscape) releaseLandscape()
}

function releaseLandscape() {
  try { screen.orientation?.unlock?.() } catch { /* Optional browser API. */ }
  if (ownFullscreen && document.fullscreenElement) document.exitFullscreen().catch(() => {})
  ownFullscreen = false
}

function updateButton(button) {
  const label = landscape ? '恢复竖屏' : '切换到横屏'
  button.setAttribute('aria-label', label)
  button.title = label
  button.querySelector('span').textContent = landscape ? '竖屏' : '横屏'
}

export function refreshOrientation() {
  const next = get('landscape', true) !== false
  if (!enabled || next === landscape) return
  landscape = next
  if (!landscape) releaseLandscape()
  fit()
  const button = document.querySelector('#orientation')
  if (button) updateButton(button)
}

export function bindOrientation() {
  const button = document.querySelector('#orientation')
  if (!enabled) {
    button.remove()
    return
  }
  updateButton(button)
  button.onclick = () => {
    landscape = !landscape
    set('landscape', landscape)
    fit()
    updateButton(button)
    if (landscape) nativeLandscape()
    else releaseLandscape()
  }
}

if (enabled) {
  fit()
  new ResizeObserver(fit).observe(frame)
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) ownFullscreen = false
    fit()
  })
  window.addEventListener('pageshow', fit)
}
