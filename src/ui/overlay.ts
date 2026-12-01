import type { Engine, HudState, QualityLevel } from '../core/engine';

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
      <div class="hint" id="hint">拖动鼠标转向 · W 前进 · A/D 平移 · Q/E 升降 · Shift 加速 · 滚轮调速</div>
      <button class="icon-btn" id="btn-settings" title="设置">⚙</button>
    </div>

    <div id="menu" class="overlay">
      <div class="menu-card">
        <div class="eyebrow">A WEBGL FLIGHT EXPERIENCE</div>
        <h1>Bloomwind</h1>
        <p class="sub">御风而行 · 写意山谷</p>
        <p class="desc">在晨雾与长风之间，飞越一片由代码实时绘就的山谷。草浪、流水、云影与光，每一帧都在你眼前生成。</p>
        <button class="primary" id="btn-start">开始飞行</button>
        <div class="menu-row">
          <label>画质
            <select id="sel-quality">
              <option value="auto">自动（推荐）</option>
              <option value="low">低</option>
              <option value="medium">中</option>
              <option value="high">高</option>
              <option value="ultra">极致</option>
            </select>
          </label>
        </div>
        <div class="controls">
          <div><kbd>拖动</kbd> 转向</div><div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 飞行</div>
          <div><kbd>Q</kbd><kbd>E</kbd> 升降</div><div><kbd>Shift</kbd> 加速</div>
          <div><kbd>滚轮</kbd> 调速</div><div><kbd>Esc</kbd> 菜单</div>
        </div>
      </div>
    </div>

    <div id="settings" class="overlay hidden">
      <div class="menu-card small">
        <h2>设置</h2>
        <label class="set-row">画质
          <select id="set-quality">
            <option value="auto">自动</option><option value="low">低</option>
            <option value="medium">中</option><option value="high">高</option><option value="ultra">极致</option>
          </select>
        </label>
        <button class="primary" id="btn-resume">继续飞行</button>
        <button class="ghost" id="btn-menu">返回主菜单</button>
      </div>
    </div>
  `;

  const $ = (s:string)=>app.querySelector(s) as HTMLElement;
  const hud=$('#hud'), menu=$('#menu'), settings=$('#settings');
  const selQuality=$('#sel-quality') as HTMLSelectElement;
  const setQualitySel=$('#set-quality') as HTMLSelectElement;
  const rSpeed=$('#r-speed'),rAlt=$('#r-alt'),rFps=$('#r-fps'),rQuality=$('#r-quality');

  function applyQuality(v:string){
    if(v==='auto'){ engine.autoQuality=true; engine.setQuality('high',true); }
    else { engine.autoQuality=false; engine.setQuality(v as QualityLevel,false); }
    selQuality.value=v; setQualitySel.value=v;
  }
  selQuality.addEventListener('change',()=>applyQuality(selQuality.value));
  setQualitySel.addEventListener('change',()=>applyQuality(setQualitySel.value));

  $('#btn-start').addEventListener('click',()=>{ menu.classList.add('hidden'); hud.classList.remove('hidden'); engine.start(); });
  $('#btn-settings').addEventListener('click',()=>{ settings.classList.remove('hidden'); engine.stop(); });
  $('#btn-resume').addEventListener('click',()=>{ settings.classList.add('hidden'); engine.start(); });
  $('#btn-menu').addEventListener('click',()=>{ settings.classList.add('hidden'); hud.classList.add('hidden'); menu.classList.remove('hidden'); engine.stop(); });
  window.addEventListener('keydown',e=>{
    if(e.code==='Escape' && !menu.classList.contains('hidden')===false && hud.classList.contains('hidden')===false){
      settings.classList.toggle('hidden');
      settings.classList.contains('hidden')?engine.start():engine.stop();
    }
  });
  setTimeout(()=>{const h=$('#hint');if(h)h.classList.add('fade');},9000);

  engine.onHud=(s:HudState)=>{
    rSpeed.textContent=String(s.speed); rAlt.textContent=String(s.altitude);
    rFps.textContent=s.fps+' FPS';
    rQuality.textContent=(s.auto?'AUTO · ':'')+s.quality.toUpperCase();
  };
}
