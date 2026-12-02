import type { Engine, HudState, QualityLevel } from '../core/engine';

/**
 * The interface follows the shipped game's own idiom: a sheet of paper pinned
 * over a plank, in its wood-and-parchment palette, with the amber accent from
 * its icon set. Everything here is CSS over the extracted ui/ textures.
 */
export function mountUI(app: HTMLElement, engine: Engine) {
  app.innerHTML = `
    <div id="hud" class="hud hidden">
      <div class="hud-left">
        <div class="brand">BLOOMWIND</div>
        <div class="readout"><span>SPEED</span><b id="r-speed">0</b><i>m/s</i></div>
        <div class="readout"><span>ALT</span><b id="r-alt">0</b><i>m</i></div>
      </div>
      <div class="hud-right">
        <div class="fps" id="r-fps">60 FPS</div>
        <div class="quality" id="r-quality">AUTO · HIGH</div>
      </div>
      <div class="crosshair"></div>
      <div class="hint" id="hint">拖动鼠标环视 · W 前进 · A/D 平移 · Q/E 升降 · Shift 或 空格 加速 · 滚轮调速</div>
      <button class="icon-btn" id="btn-settings" title="设置">⚙</button>
    </div>

    <div id="menu" class="overlay">
      <div class="sheet">
        <div class="eyebrow">A WEBGL FLIGHT EXPERIENCE</div>
        <h1>Bloomwind</h1>
        <p class="sub">御风而行 · 写意山谷</p>
        <p class="desc">在晨雾与长风之间，飞越一片由代码实时绘就的山谷。<br/>草浪、流水、云影与光，每一帧都在你眼前生成。</p>
        <button class="primary" id="btn-start">开 始 飞 行</button>
        <div class="menu-row">
          <label>画质
            <select id="sel-quality">
              <option value="auto">自动（推荐）</option>
              <option value="low">流畅</option>
              <option value="medium">均衡</option>
              <option value="high">精细</option>
              <option value="ultra">极致</option>
            </select>
          </label>
        </div>
        <div class="keys">
          <div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 飞行</div>
          <div><kbd>Shift</kbd> / <kbd>空格</kbd> 加速</div>
          <div><kbd>Q</kbd><kbd>E</kbd> 升降</div>
          <div>拖动鼠标 环视</div>
          <div>滚轮 调速</div>
          <div><kbd>Esc</kbd> 设置</div>
        </div>
      </div>
    </div>

    <div id="settings" class="overlay hidden">
      <div class="sheet">
        <h2>设置</h2>
        <div class="set-row"><span>画质</span>
          <select id="sel-quality2">
            <option value="auto">自动（推荐）</option>
            <option value="low">流畅</option>
            <option value="medium">均衡</option>
            <option value="high">精细</option>
            <option value="ultra">极致</option>
          </select>
        </div>
        <div class="set-row"><span>当前渲染</span><b id="r-quality2">—</b></div>
        <button class="ghost" id="btn-resume">继 续 飞 行</button>
        <button class="ghost" id="btn-menu">返 回 主 菜 单</button>
      </div>
    </div>
  `;

  const $ = (s: string) => app.querySelector(s) as HTMLElement;
  const menu = $('#menu'), hud = $('#hud'), settings = $('#settings');
  const selQuality = $('#sel-quality') as HTMLSelectElement;
  const setQualitySel = $('#sel-quality2') as HTMLSelectElement;
  const rSpeed = $('#r-speed'), rAlt = $('#r-alt'), rFps = $('#r-fps');
  const rQuality = $('#r-quality'), rQuality2 = $('#r-quality2');
  const hint = $('#hint');

  function applyQuality(v: string) {
    if (v === 'auto') engine.setQuality(engine.quality, true);
    else engine.setQuality(v as QualityLevel, false);
    selQuality.value = v; setQualitySel.value = v;
  }
  selQuality.addEventListener('change', () => applyQuality(selQuality.value));
  setQualitySel.addEventListener('change', () => applyQuality(setQualitySel.value));

  $('#btn-start').addEventListener('click', () => {
    menu.classList.add('hidden');
    hud.classList.remove('hidden');
    engine.start();
  });
  $('#btn-settings').addEventListener('click', () => {
    settings.classList.remove('hidden');
    engine.stop();
  });
  $('#btn-resume').addEventListener('click', () => {
    settings.classList.add('hidden');
    engine.start();
  });
  $('#btn-menu').addEventListener('click', () => {
    settings.classList.add('hidden');
    hud.classList.add('hidden');
    menu.classList.remove('hidden');
    engine.stop();
  });

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape') return;
    if (menu.classList.contains('hidden')) {
      const open = !settings.classList.contains('hidden');
      settings.classList.toggle('hidden', open);
      if (open) engine.start(); else engine.stop();
    }
  });

  setTimeout(() => hint?.classList.add('fade'), 12000);

  engine.onHud = (s: HudState) => {
    rSpeed.textContent = String(s.speed);
    rAlt.textContent = String(s.altitude);
    rFps.textContent = s.fps + ' FPS';
    const label = (s.auto ? 'AUTO · ' : '') + s.quality.toUpperCase();
    rQuality.textContent = label;
    rQuality2.textContent = label;
  };
}
