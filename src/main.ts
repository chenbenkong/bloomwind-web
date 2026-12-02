import './style.css';
import { Engine } from './core/engine';
import { mountUI } from './ui/overlay';

const menuArt = new URL(import.meta.env.BASE_URL + 'assets/original/title_near.webp', document.baseURI).href;
document.documentElement.style.setProperty('--menu-art', "url('" + menuArt + "')");

const app = document.getElementById('app')!;

// Two separate hosts: the WebGL canvas must never be wiped by UI rendering.
const stage = document.createElement('div');
stage.id = 'stage';
const uiHost = document.createElement('div');
uiHost.id = 'ui';
app.append(stage, uiHost);

const engine = new Engine(stage);
mountUI(uiHost, engine);

/**
 * The valley is ~10 MB of baked terrain plus a thousand props, so the boot
 * screen has to stay up until the world is actually built. Hiding it after two
 * frames — as this used to — dropped the player onto an empty canvas, which
 * read as a black screen even though the scene was still loading.
 */
const boot = document.getElementById('boot');
const hideBoot = () => {
  if (!boot) return;
  boot.classList.add('hide');
  setTimeout(() => boot.remove(), 800);
};

const status = boot?.querySelector('p');
if (status) status.textContent = '正在载入山谷…';

let revealed = false;
const reveal = () => {
  if (revealed) return;
  revealed = true;
  // Show the valley behind the menu instead of a black plate.
  engine.renderIdle();
  hideBoot();
};

engine.onReady = reveal;

// If loading fails outright, do not trap the player behind the boot screen.
setTimeout(() => {
  if (!revealed) {
    if (status) status.textContent = '载入较慢，请稍候…';
  }
}, 12000);
setTimeout(reveal, 45000);
