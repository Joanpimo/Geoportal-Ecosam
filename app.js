/* ==========================================================
   GEOPORTAL · Lógica de la aplicación
   Requiere: Leaflet 1.9.x y supabase-js v2
   ========================================================== */
(() => {
  'use strict';

  /* ---------------- Configuración ---------------- */
  const SUPABASE_URL = 'https://jiutigbvcocmpthtfexa.supabase.co';
  const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImppdXRpZ2J2Y29jbXB0aHRmZXhhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3ODIwNzIsImV4cCI6MjExMTM1ODA3Mn0.YedfUZdoQbiVvKxr1DSSPTcn0LRILkz4965UQ47q6hQ';

  const CENTRO_INICIAL = [-3.99, -79.20]; // Loja
  const ZOOM_INICIAL = 12;

  // Capas: tabla, tipo de geometría y color
  const capas = [
    // 1. Puntos
    { tabla: 'bomberos_wgs84', nombre: 'Bomberos',       emoji: '🚒', tipo: 'punto',    color: '#e53935' },
    { tabla: 'policia_wgs84',  nombre: 'Policía',        emoji: '👮', tipo: 'punto',    color: '#1a1aff' },
    { tabla: 'salud_wgs84',    nombre: 'Salud',          emoji: '🏥', tipo: 'punto',    color: '#2ecc40' },
    { tabla: 'reportes',       nombre: 'Reportes',       emoji: '📢', tipo: 'punto',    color: '#ff9800' },
    // 2. Líneas
    { tabla: 'alcantarillado', nombre: 'Alcantarillado', emoji: '🚰', tipo: 'linea',    color: '#8d5524' },
    // 3. Polígonos
    { tabla: 'agua_potable',   nombre: 'Agua Potable',   emoji: '💧', tipo: 'poligono', color: '#1e66f5' },
    { tabla: 'barrios',        nombre: 'Barrios',        emoji: '🏘️', tipo: 'poligono', color: '#f57c00' }
  ];

  // Orden de dibujo: polígonos al fondo, líneas en medio y puntos arriba
  const prioridadDibujo = { poligono: 0, linea: 1, punto: 2 };
  function ordenarCapasEnMapa() {
    capas
      .filter(c => capasEnMapa[c.tabla])
      .sort((a, b) => prioridadDibujo[a.tipo] - prioridadDibujo[b.tipo])
      .forEach(c => capasEnMapa[c.tabla].bringToFront());
  }

  const tiposRequerimiento = ['Bache', 'Alumbrado público', 'Basura', 'Fuga de agua', 'Alcantarillado', 'Seguridad', 'Otro'];

  const mapasBase = {
    calles: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      attr: 'Tiles &copy; Esri'
    },
    satelite: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attr: 'Tiles &copy; Esri, Maxar, Earthstar Geographics'
    },
    claro: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      attr: 'Tiles &copy; Esri, HERE, Garmin'
    }
  };

  /* ---------------- Utilidades ---------------- */
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fmtNum = (n) => Number(n).toLocaleString('es-EC', { maximumFractionDigits: 2 });
  const esMovil = () => window.matchMedia('(max-width: 820px)').matches;

  const ICONOS = {
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>',
    zoom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>'
  };

  function toast(texto, { tipo = 'ok', cargando = false, ms = 2800 } = {}) {
    const el = document.createElement('div');
    el.className = 'toast' + (tipo === 'err' ? ' err' : '');
    el.innerHTML = (cargando ? '<span class="spinner"></span>' : '') + `<span>${esc(texto)}</span>`;
    $('toasts').appendChild(el);
    const quitar = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
    if (!cargando) setTimeout(quitar, ms);
    return quitar;
  }

  /* ---------------- Mapa ---------------- */
  const mapa = L.map('map', { zoomControl: false }).setView(CENTRO_INICIAL, ZOOM_INICIAL);
  L.control.zoom({ position: 'bottomright' }).addTo(mapa);
  L.control.scale({ position: 'bottomleft', imperial: false }).addTo(mapa);

  let baseActual = L.tileLayer(mapasBase.calles.url, { maxZoom: 19, attribution: mapasBase.calles.attr }).addTo(mapa);

  document.querySelectorAll('.bm').forEach(btn => {
    btn.addEventListener('click', () => {
      const b = mapasBase[btn.dataset.base];
      mapa.removeLayer(baseActual);
      baseActual = L.tileLayer(b.url, { maxZoom: 19, attribution: b.attr }).addTo(mapa);
      baseActual.bringToBack();
      document.querySelectorAll('.bm').forEach(x => x.classList.toggle('active', x === btn));
    });
  });

  mapa.on('mousemove', (e) => {
    $('coordsMapa').textContent = `${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`;
  });

  /* ---------------- Panel lateral y pestañas ---------------- */
  const app = document.querySelector('.app');

  function alternarPanel(forzar) {
    const colapsar = forzar !== undefined ? forzar : !app.classList.contains('collapsed');
    app.classList.toggle('collapsed', colapsar);
    setTimeout(() => mapa.invalidateSize(), 320);
  }
  $('btnPanel').addEventListener('click', () => alternarPanel());
  $('btnCerrarPanel').addEventListener('click', () => alternarPanel(true));
  if (esMovil()) app.classList.add('collapsed');

  function cerrarPanelMovil() { if (esMovil()) alternarPanel(true); }

  function irAPestana(nombre) {
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === nombre));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + nombre));
  }
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => irAPestana(t.dataset.tab)));

  /* ---------------- Conexión Supabase ---------------- */
  const cliente = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const capasEnMapa = {}; // tabla -> L.geoJSON
  const filasLayer = {};  // tabla -> elemento <div> de la lista
  const htmlPoligonos = []; // info de polígonos bajo el clic

  function estadoConexion(ok, texto) {
    $('dotEstado').className = 'dot ' + (ok ? 'ok' : 'err');
    $('textoConexion').textContent = texto;
  }

  function conectar() {
    // Actualización automática cuando alguien envía un reporte
    cliente.channel('reportes-nuevos')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'reportes' }, () => refrescarReportes())
      .subscribe((estado) => {
        if (estado === 'SUBSCRIBED') estadoConexion(true, 'Conectado · datos en tiempo real');
        else if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT') estadoConexion(true, 'Conectado · sin tiempo real');
      });
    estadoConexion(true, 'Conectado a la base de datos');
    construirListaCapas();
  }

  /* ---------------- Lista de capas ---------------- */
  function construirListaCapas() {
    const lista = $('listaCapas');
    lista.innerHTML = '';
    const nombresTipo = { punto: 'Puntos', linea: 'Líneas', poligono: 'Polígonos' };

    capas.forEach(c => {
      const fila = document.createElement('div');
      fila.className = 'layer';
      fila.innerHTML = `
        <div class="layer-icon" style="background:${c.color}1f">${c.emoji}</div>
        <div class="layer-info">
          <div class="layer-name">${c.nombre}</div>
          <div class="layer-meta">
            <span class="shape ${c.tipo}" style="background:${c.color}"></span>
            <span>${nombresTipo[c.tipo]}</span>
            <span class="count-badge" hidden></span>
          </div>
        </div>
        <button class="layer-zoom" title="Acercar a la capa">${ICONOS.zoom}</button>
        <label class="switch">
          <input type="checkbox" id="chk_${c.tabla}" aria-label="Mostrar ${c.nombre}">
          <span class="track"></span>
        </label>`;

      const chk = fila.querySelector('input');
      chk.addEventListener('change', () => {
        fila.classList.toggle('on', chk.checked);
        chk.checked ? cargarCapa(c) : quitarCapa(c);
      });
      // clic en la fila (fuera del interruptor y del botón) también alterna
      fila.addEventListener('click', (e) => {
        if (e.target.closest('.switch') || e.target.closest('.layer-zoom')) return;
        chk.checked = !chk.checked;
        chk.dispatchEvent(new Event('change'));
      });
      fila.querySelector('.layer-zoom').addEventListener('click', () => {
        const capa = capasEnMapa[c.tabla];
        if (capa && capa.getBounds().isValid()) mapa.fitBounds(capa.getBounds(), { padding: [40, 40] });
      });

      filasLayer[c.tabla] = fila;
      lista.appendChild(fila);
    });
  }

  $('btnOcultarTodas').addEventListener('click', () => {
    capas.forEach(c => {
      const chk = $('chk_' + c.tabla);
      if (chk && chk.checked) { chk.checked = false; chk.dispatchEvent(new Event('change')); }
    });
  });

  /* ---------------- Carga de capas ---------------- */
  // Lee todas las filas en bloques de 1000 (límite por defecto de Supabase)
  async function leerTodo(tabla) {
    const paso = 1000;
    let desde = 0, todo = [];
    while (true) {
      const { data, error } = await cliente.from(tabla).select('*').range(desde, desde + paso - 1);
      if (error) throw error;
      todo = todo.concat(data);
      if (data.length < paso) break;
      desde += paso;
    }
    return todo;
  }

  function htmlFicha(c, props, secundaria = false) {
    const filas = Object.entries(props)
      .filter(([, v]) => v !== null && v !== '')
      .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`)
      .join('');
    return `<div class="pop-head${secundaria ? ' sub' : ''}">${c.emoji} ${c.nombre}</div>
            <table>${filas || '<tr><td colspan="2">Sin atributos</td></tr>'}</table>`;
  }

  async function cargarCapa(c, ajustar = true) {
    const fila = filasLayer[c.tabla];
    const chk = $('chk_' + c.tabla);
    fila.classList.add('loading');
    const cerrarToast = toast(`Cargando ${c.nombre}…`, { cargando: true });

    try {
      const filas = await leerTodo(c.tabla);
      const features = filas
        .filter(f => f.geom)
        .map(f => {
          const { geom, ...props } = f;
          return { type: 'Feature', properties: props, geometry: geom };
        });

      const capa = L.geoJSON({ type: 'FeatureCollection', features }, {
        pointToLayer: (f, latlng) => L.circleMarker(latlng, {
          radius: 7, bubblingMouseEvents: false, color: '#fff', weight: 2, fillColor: c.color, fillOpacity: 0.95
        }),
        onEachFeature: (f, layer) => {
          if (c.tipo === 'poligono') {
            // se muestra dentro del popup del clic en el mapa
            layer.on('click', () => htmlPoligonos.push(htmlFicha(c, f.properties, true)));
          } else {
            layer.bindPopup(`<div class="pop">${htmlFicha(c, f.properties)}</div>`, { maxHeight: 300 });
          }
          if (c.tabla === 'barrios' && f.properties.BARRIO) {
            // La etiqueta aparece solo al pasar el cursor y sigue al puntero
            layer.bindTooltip(String(f.properties.BARRIO), {
              sticky: true, direction: 'top', offset: [0, -8], className: 'etiqueta-barrio'
            });
            layer.on('mouseover', () => layer.setStyle({ weight: 3, fillOpacity: 0.5 }));
            layer.on('mouseout',  () => capa.resetStyle(layer));
          }
        },
        style: () => c.tipo === 'linea'
          ? { color: c.color, weight: 3, opacity: .9, bubblingMouseEvents: false }
          : { color: c.color, weight: 1.5, fillColor: c.color, fillOpacity: 0.28 }
      });

      cerrarToast();
      fila.classList.remove('loading');

      // si el usuario la desmarcó mientras cargaba
      if (!chk.checked) return;

      if (capasEnMapa[c.tabla]) mapa.removeLayer(capasEnMapa[c.tabla]); // evita duplicados
      capa.addTo(mapa);
      capasEnMapa[c.tabla] = capa;
      ordenarCapasEnMapa();

      const badge = fila.querySelector('.count-badge');
      badge.textContent = features.length.toLocaleString('es-EC');
      badge.hidden = false;

      toast(`${c.nombre}: ${features.length.toLocaleString('es-EC')} elementos`);
      if (features.length && ajustar) mapa.fitBounds(capa.getBounds(), { padding: [40, 40] });
    } catch (err) {
      cerrarToast();
      fila.classList.remove('loading', 'on');
      chk.checked = false;
      toast(`Error al cargar ${c.nombre}: ${err.message}`, { tipo: 'err', ms: 5000 });
    }
  }

  function quitarCapa(c) {
    if (capasEnMapa[c.tabla]) {
      mapa.removeLayer(capasEnMapa[c.tabla]);
      delete capasEnMapa[c.tabla];
    }
    const badge = filasLayer[c.tabla].querySelector('.count-badge');
    badge.hidden = true;
  }

  function refrescarReportes() {
    const capaRep = capas.find(c => c.tabla === 'reportes');
    if ($('chk_reportes')?.checked) cargarCapa(capaRep, false);
  }

  /* ---------------- Buscador de barrios ---------------- */
  let capaBarrioSel = null;
  let temporizador = null;
  let ultimaBusqueda = 0;

  $('buscador').addEventListener('input', (e) => {
    clearTimeout(temporizador);
    const texto = e.target.value;
    temporizador = setTimeout(() => buscarBarrios(texto), 250);
  });

  async function buscarBarrios(texto) {
    const cont = $('resultadosBusqueda');
    texto = texto.trim();
    if (texto.length < 2) { cont.innerHTML = ''; return; }

    const id = ++ultimaBusqueda;
    const { data, error } = await cliente
      .from('barrios')
      .select('id, BARRIO')
      .ilike('BARRIO', `%${texto}%`)
      .order('BARRIO')
      .limit(10);
    if (id !== ultimaBusqueda) return; // llegó una búsqueda más reciente

    cont.innerHTML = '';
    if (error) { cont.innerHTML = `<div class="info err-text">Error: ${esc(error.message)}</div>`; return; }
    if (!data.length) { cont.innerHTML = '<div class="info">Sin resultados</div>'; return; }

    data.forEach(b => {
      const div = document.createElement('div');
      div.className = 'res-item';
      div.innerHTML = `${ICONOS.pin}<span>${esc(b.BARRIO)}</span>`;
      div.addEventListener('click', () => seleccionarBarrio(b.id, b.BARRIO));
      cont.appendChild(div);
    });
  }

  async function seleccionarBarrio(id, nombre) {
    const res = $('resultado');
    res.innerHTML = '<p class="muted small" style="margin-top:14px">Consultando…</p>';
    $('resultadosBusqueda').innerHTML = '';
    $('buscador').value = nombre;

    const { data, error } = await cliente.rpc('resumen_barrio', { p_barrio_id: id });
    if (error) { res.innerHTML = `<p class="err-text" style="margin-top:14px">Error: ${esc(error.message)}</p>`; return; }

    // Resaltar y acercar al barrio
    if (capaBarrioSel) mapa.removeLayer(capaBarrioSel);
    if (data.geom) {
      capaBarrioSel = L.geoJSON(data.geom, {
        style: { color: '#0b2a5b', weight: 3, fillColor: '#3b8af5', fillOpacity: 0.18, dashArray: '6 4' }
      }).addTo(mapa);
      mapa.fitBounds(capaBarrioSel.getBounds(), { padding: [40, 40] });
      cerrarPanelMovil();
    }

    const si = (n) => n > 0
      ? `<div class="val yes">Sí · ${n}</div>`
      : '<div class="val no">No</div>';
    const alc = data.longitud_alcantarillado_m > 0
      ? `<div class="val yes">${fmtNum(data.longitud_alcantarillado_m)} m</div>`
      : '<div class="val no">No hay alcantarillado</div>';

    res.innerHTML = `
      <div class="summary">
        <div class="summary-head"><small>Barrio seleccionado</small><strong>${esc(data.barrio)}</strong></div>
        <div class="summary-grid">
          <div class="stat wide"><div class="lbl">🚰 Alcantarillado</div>${alc}</div>
          <div class="stat"><div class="lbl">🚒 Bomberos</div>${si(data.bomberos)}</div>
          <div class="stat"><div class="lbl">👮 Policía</div>${si(data.policia)}</div>
          <div class="stat wide"><div class="lbl">🏥 Salud</div>${si(data.salud)}</div>
        </div>
      </div>`;
  }

  /* ---------------- Reportes ciudadanos ---------------- */
  const selTipo = $('repTipo');
  selTipo.innerHTML = '<option value="">Selecciona un tipo…</option>' +
    tiposRequerimiento.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('');

  let ubicacionReporte = null; // { lat, lng }
  let marcadorReporte = null;
  let modoSeleccion = false;

  function mostrarMsg(html) { $('msgReporte').innerHTML = html; }
  const msgOk   = (t) => `<span class="ok">${esc(t)}</span>`;
  const msgErr  = (t) => `<span class="error">${esc(t)}</span>`;
  const msgInfo = (t) => `<span class="info">${esc(t)}</span>`;

  function obtenerUbicacion() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('Tu navegador no permite obtener la ubicación.'));
      navigator.geolocation.getCurrentPosition(
        pos => resolve(pos.coords),
        err => reject(new Error('No se pudo obtener tu ubicación (' + err.message + ').')),
        { enableHighAccuracy: true, timeout: 15000 }
      );
    });
  }

  function setUbicacion(lat, lng) {
    ubicacionReporte = { lat, lng };
    if (marcadorReporte) mapa.removeLayer(marcadorReporte);
    marcadorReporte = L.marker([lat, lng]).addTo(mapa);
    $('coordsReporte').textContent = `📍 ${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    $('camposReporte').hidden = false;
  }

  function desactivarSeleccion() {
    modoSeleccion = false;
    mapa.getContainer().style.cursor = '';
    $('bannerSeleccion').hidden = true;
  }

  function activarSeleccion() {
    modoSeleccion = true;
    mapa.getContainer().style.cursor = 'crosshair';
    $('bannerSeleccion').hidden = false;
    mostrarMsg(msgInfo('Haz clic en el mapa para marcar la ubicación.'));
    cerrarPanelMovil();
  }

  async function usarMiUbicacion() {
    desactivarSeleccion();
    mostrarMsg(msgInfo('Obteniendo tu ubicación…'));
    try {
      const c = await obtenerUbicacion();
      setUbicacion(c.latitude, c.longitude);
      mapa.setView([c.latitude, c.longitude], 16);
      mostrarMsg(msgOk('Ubicación obtenida'));
    } catch (err) {
      mostrarMsg(msgErr(err.message));
    }
  }

  function limpiarFormulario() {
    $('repNombre').value = '';
    selTipo.value = '';
    $('repComentarios').value = '';
    $('coordsReporte').textContent = '';
    $('camposReporte').hidden = true;
    ubicacionReporte = null;
    if (marcadorReporte) { mapa.removeLayer(marcadorReporte); marcadorReporte = null; }
    desactivarSeleccion();
  }

  async function enviarReporte() {
    const btn = $('btnReporte');
    const nombre = $('repNombre').value.trim();
    const tipo = selTipo.value;
    const comentarios = $('repComentarios').value.trim();

    if (!ubicacionReporte) { mostrarMsg(msgErr('Primero indica la ubicación: usa tu ubicación o selecciónala en el mapa.')); return; }
    if (!nombre || !tipo) { mostrarMsg(msgErr('Escribe tu nombre y elige el tipo de requerimiento.')); return; }

    const { lat, lng } = ubicacionReporte;
    btn.disabled = true;
    mostrarMsg(msgInfo('Enviando reporte…'));
    try {
      const { error } = await cliente.from('reportes').insert({
        nombre, tipo_requerimiento: tipo, comentarios, lat, long: lng
      });
      if (error) throw error;

      limpiarFormulario();
      mostrarMsg(msgOk('✅ Reporte enviado. ¡Gracias por colaborar!'));

      // Mostrar la capa de reportes y acercar el mapa a la ubicación enviada
      const chk = $('chk_reportes');
      if (!chk.checked) {
        chk.checked = true;
        filasLayer['reportes'].classList.add('on');
        await cargarCapa(capas.find(c => c.tabla === 'reportes'), false);
      } else {
        refrescarReportes();
      }
      mapa.setView([lat, lng], 16);
      cerrarPanelMovil();
    } catch (err) {
      mostrarMsg(msgErr(err.message));
    } finally {
      btn.disabled = false;
    }
  }

  $('btnMiUbicacion').addEventListener('click', usarMiUbicacion);
  $('btnSeleccionar').addEventListener('click', activarSeleccion);
  $('btnReporte').addEventListener('click', enviarReporte);
  $('btnCancelarReporte').addEventListener('click', () => { limpiarFormulario(); mostrarMsg(''); });
  $('btnCancelarSel').addEventListener('click', () => { desactivarSeleccion(); mostrarMsg(''); });

  /* ---------------- Distancia desde un punto del mapa ---------------- */
  function fmtDist(m) {
    if (m === null || m === undefined) return 'sin datos';
    return m >= 1000
      ? fmtNum(m / 1000) + ' km'
      : Number(m).toLocaleString('es-EC', { maximumFractionDigits: 0 }) + ' m';
  }

  const lineasDist = L.layerGroup().addTo(mapa);
  let ultimoClic = 0;

  mapa.on('click', async (e) => {
    if (modoSeleccion) { // el clic sirve para elegir la ubicación del reporte
      htmlPoligonos.splice(0);
      setUbicacion(e.latlng.lat, e.latlng.lng);
      desactivarSeleccion();
      mostrarMsg(msgOk('Ubicación seleccionada'));
      alternarPanel(false);
      irAPestana('reportar');
      return;
    }

    const idClic = ++ultimoClic;
    lineasDist.clearLayers();
    const extra = htmlPoligonos.splice(0);

    const popup = L.popup({ maxHeight: 320 })
      .setLatLng(e.latlng)
      .setContent('<div class="pop-body">📍 Calculando distancias…</div>')
      .openOn(mapa);
    popup.on('remove', () => lineasDist.clearLayers());

    const { data, error } = await cliente.rpc('distancias_punto', { p_lng: e.latlng.lng, p_lat: e.latlng.lat });
    if (idClic !== ultimoClic) return; // llegó un clic más nuevo

    let html;
    if (error) {
      html = `<div class="pop-body err-text">Error: ${esc(error.message)}</div>`;
    } else {
      const filas = [
        ['🚒 Bomberos', data.bomberos?.distancia_m],
        ['👮 Policía',  data.policia?.distancia_m],
        ['🏥 Salud',    data.salud?.distancia_m]
      ].map(([n, d]) => `<div class="dist-row"><span>${n}</span><b>${fmtDist(d)}</b></div>`).join('');

      html = `<div class="pop-head">${ICONOS.pin.replace('<svg', '<svg width="16" height="16"')} Distancia al más cercano</div>
              <div class="pop-body">${filas}</div>`;

      // líneas desde el punto clicado hasta el más cercano de cada tipo
      [['bomberos', 'bomberos_wgs84'], ['policia', 'policia_wgs84'], ['salud', 'salud_wgs84']].forEach(([k, tabla]) => {
        if (!data[k]) return;
        const color = capas.find(c => c.tabla === tabla).color;
        L.polyline([[e.latlng.lat, e.latlng.lng], [data[k].lat, data[k].lng]],
          { color, weight: 3, dashArray: '6 6', interactive: false }).addTo(lineasDist);
      });
    }
    if (extra.length) html += extra.join('');
    popup.setContent(`<div class="pop">${html}</div>`);
  });

  /* ---------------- Inicio ---------------- */
  conectar();
})();
