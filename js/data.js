// Serteacom OT — catálogos y datos de demostración (todos los nombres son ficticios)
window.OT_CONF = (function () {
  var SERVICIOS = [
    { k: 'bombas', t: 'Bombas sumergibles y estacionarias' },
    { k: 'motores', t: 'Motores eléctricos CC y CA' },
    { k: 'bobinado', t: 'Bobinado industrial' },
    { k: 'reductores', t: 'Reductores y motorreductores' },
    { k: 'ventiladores', t: 'Electroventiladores centrífugos y axiales' },
    { k: 'mecanica', t: 'Mecánica de precisión' },
    { k: 'vibraciones', t: 'Análisis de vibraciones' },
    { k: 'balanceo', t: 'Balanceo dinámico' },
    { k: 'alineacion', t: 'Alineación láser' },
    { k: 'ensayos', t: 'Ensayos eléctricos' },
    { k: 'automatizacion', t: 'Proyectos de automatización' },
    { k: 'terreno', t: 'Servicios en terreno, montaje y desmontaje' }
  ];

  var CHECK = {
    bombas: ['Prueba inicial y registro fotográfico', 'Desarme, lavado e inspección dimensional', 'Medición de aislación del motor', 'Cambio de sellos mecánicos', 'Cambio de rodamientos', 'Revisión de impulsor y difusor', 'Armado y prueba de funcionamiento', 'Pintura y rotulado'],
    motores: ['Pruebas eléctricas de recepción', 'Desarme y limpieza', 'Secado de bobinados', 'Cambio de rodamientos', 'Revisión de ejes y alojamientos', 'Balanceo dinámico del rotor', 'Armado y prueba en vacío', 'Pruebas eléctricas finales'],
    bobinado: ['Registro de datos de bobinado original', 'Retiro de bobinas y limpieza del núcleo', 'Prueba de pérdidas en el núcleo', 'Bobinado', 'Impregnación y horneado', 'Prueba de aislación y surge', 'Prueba de alto potencial'],
    reductores: ['Desarme e inspección de engranajes', 'Medición de juegos y holguras', 'Cambio de rodamientos y retenes', 'Lubricación según especificación', 'Prueba en vacío'],
    ventiladores: ['Inspección de rodete y carcasa', 'Cambio de rodamientos', 'Balanceo dinámico del rodete', 'Mantención del motor', 'Prueba de funcionamiento'],
    mecanica: ['Revisión de plano o muestra', 'Mecanizado', 'Tratamiento o terminación', 'Control dimensional'],
    vibraciones: ['Definición de puntos de medición', 'Medición en operación', 'Análisis espectral', 'Diagnóstico y recomendaciones'],
    balanceo: ['Medición de vibración inicial', 'Balanceo en uno o dos planos', 'Corrección de masas', 'Medición final'],
    alineacion: ['Corrección de pie cojo', 'Medición de desalineamiento', 'Alineación con calzas', 'Medición final'],
    ensayos: ['Resistencia de aislación e índice de polarización', 'Resistencia óhmica de bobinados', 'Prueba de surge', 'Prueba de alto potencial'],
    automatizacion: ['Levantamiento en terreno', 'Diseño y planos', 'Armado de tablero', 'Programación', 'Puesta en marcha y capacitación'],
    terreno: ['Análisis de riesgos y permisos', 'Desmontaje', 'Traslado', 'Montaje y alineación', 'Puesta en marcha']
  };

  var PARAMS = ['Resistencia de aislación', 'Índice de polarización', 'Resistencia óhmica', 'Corriente de vacío', 'Vibración global', 'Temperatura de rodamiento', 'Caudal', 'Presión', 'Tensión de prueba', 'Desalineamiento paralelo'];
  var UNITS = ['MΩ', '', 'Ω', 'A', 'mm/s', '°C', 'l/s', 'bar', 'kV', 'mm'];

  var FLOW = ['solicitada', 'asignada', 'diagnostico', 'cotizacion', 'aprobacion', 'ejecucion', 'revision', 'despacho', 'coordinado', 'entregada', 'cerrada'];
  var ST = {
    solicitada: { l: 'Nueva solicitud', who: 'jefe', short: 'Solicitud' },
    asignada: { l: 'Asignada', who: 'tecnico', short: 'Asignación' },
    diagnostico: { l: 'En diagnóstico', who: 'tecnico', short: 'Diagnóstico' },
    cotizacion: { l: 'Presupuesto en preparación', who: 'jefe', short: 'Presupuesto' },
    aprobacion: { l: 'Esperando aprobación', who: 'cliente', short: 'Aprobación' },
    ejecucion: { l: 'En ejecución', who: 'tecnico', short: 'Ejecución' },
    revision: { l: 'Control de calidad', who: 'jefe', short: 'Control de calidad' },
    despacho: { l: 'Lista para entrega', who: 'cliente', short: 'Lista' },
    coordinado: { l: 'Entrega coordinada', who: 'jefe', short: 'Coordinación' },
    entregada: { l: 'Entregada', who: 'cliente', short: 'Entrega' },
    cerrada: { l: 'Cerrada', who: null, short: 'Cierre' },
    rechazada: { l: 'Rechazada', who: null, short: 'Rechazada' },
    cancelada: { l: 'Cancelada', who: null, short: 'Cancelada' }
  };

  var DOCS = [{ k: 'SOLPED', t: 'Solicitud de pedido (SOLPED)' }, { k: 'OC', t: 'Orden de compra (OC)' }, { k: 'HES', t: 'Hoja de entrada de servicio (HES)' }, { k: 'TAG', t: 'TAG del cliente' }];
  var DOC_EST = { pendiente: 'Pendiente', recibido: 'Recibido', noaplica: 'No aplica' };
  // Empresas emisoras de Serteacom (razones sociales y RUT ficticios)
  var EMISORAS = [
    { id: 'em1', razon: 'Serteacom Servicios Industriales SpA', rut: '77.000.101-3', giro: 'Reparación de maquinaria y equipos eléctricos', direccion: 'Javiera Carrera 118', comuna: 'Colina', telefono: '+56 2 2000 0001' },
    { id: 'em2', razon: 'Serteacom Ingeniería y Montajes Ltda.', rut: '77.000.202-8', giro: 'Servicios de ingeniería y montaje industrial', direccion: 'Av. Industrial 2450, bodega 7', comuna: 'Quilicura', telefono: '+56 2 2000 0002' }
  ];
  // Criticidad de la OT (los niveles que usa hoy Serteacom). Reemplaza la antigua «prioridad» (crítica → urgente)
  var CRIT = [{ k: 'normal', t: 'Normal' }, { k: 'alta', t: 'Alta importancia' }, { k: 'urgente', t: 'Urgente' }, { k: 'emergencia', t: 'Emergencia' }];
  // Formas de pago del presupuesto y la factura (días para calcular el vencimiento)
  // Salidas no conformes (ISO 9001, cláusula 8.7 y 10.2)
  var NC_ORIGEN = { producto: 'Producto no conforme', proceso: 'Proceso', reclamo: 'Reclamo de cliente', auditoria: 'Auditoría' };
  var NC_TIPO = { correctiva: 'Correctiva', preventiva: 'Preventiva', mejora: 'Mejora' };
  var NC_ESTADO = { abierta: 'Abierta', encurso: 'En curso', cumplida: 'Cumplida' };
  var NC_PROCESOS = ['Recepción', 'Diagnóstico', 'Reparación', 'Control de calidad', 'Despacho', 'Compras', 'Administración'];
  // Facturación: estados y medios de pago
  var FAC_EST = { emitida: 'Emitida', factoring: 'Cedida a factoring', parcial: 'Pagada parcial', pagada: 'Pagada', anulada: 'Anulada' };
  var MEDIOS_PAGO = ['Transferencia', 'Cheque', 'Depósito', 'Vale vista', 'Compensación'];
  var FORMAS_PAGO = [{ k: 'contado', t: 'Al día (contado)', dias: 0 }, { k: '30', t: '30 días', dias: 30 }, { k: '60', t: '60 días', dias: 60 }, { k: '90', t: '90 días', dias: 90 }, { k: 'factoring', t: 'Factoring (30 días)', dias: 30 }];
  // Catálogo de trabajos: rango de potencia en kW (se puede ingresar en HP), precio en UF o en pesos (valores ficticios)
  function cat(id, codigo, desc, tipo, min, max, moneda, precio) { return { id: id, codigo: codigo, desc: desc, tipoEquipo: tipo, potMin: min, potMax: max, moneda: moneda, precio: precio }; }
  var CATALOGO = [
    cat('k1', 'MOT-RB-01', 'Rebobinado motor de baja tensión hasta 15 kW', 'Motor eléctrico', 0, 15, 'UF', 18),
    cat('k2', 'MOT-RB-02', 'Rebobinado motor de baja tensión de 15 a 75 kW', 'Motor eléctrico', 15, 75, 'UF', 42),
    cat('k3', 'MOT-RB-03', 'Rebobinado motor de baja tensión de 75 a 250 kW', 'Motor eléctrico', 75, 250, 'UF', 95),
    cat('k4', 'MOT-MT-01', 'Rebobinado motor de media tensión de 250 a 1.000 kW', 'Motor eléctrico', 250, 1000, 'UF', 310),
    cat('k5', 'MOT-MG-01', 'Mantención general de motor (rodamientos, limpieza, barniz) hasta 37 kW', 'Motor eléctrico', 0, 37, 'CLP', 380000),
    cat('k6', 'MOT-MG-02', 'Mantención general de motor de 37 a 150 kW', 'Motor eléctrico', 37, 150, 'CLP', 690000),
    cat('k7', 'BOM-SU-01', 'Reparación de bomba sumergible hasta 30 kW', 'Bomba sumergible', 0, 30, 'UF', 22),
    cat('k8', 'BOM-SU-02', 'Reparación de bomba sumergible de 30 a 75 kW', 'Bomba sumergible', 30, 75, 'UF', 38),
    cat('k9', 'BOM-DR-01', 'Reparación de bomba de drenaje de 50 a 110 kW', 'Bomba de drenaje', 50, 110, 'UF', 48),
    cat('k10', 'RED-PL-01', 'Mantención de reductor planetario', 'Reductor', null, null, 'CLP', 950000),
    cat('k11', 'VEN-CE-01', 'Mantención de ventilador centrífugo hasta 75 kW', 'Ventilador centrífugo', 0, 75, 'UF', 26),
    cat('k12', 'MRD-01', 'Mantención de motorreductor hasta 11 kW', 'Motorreductor', 0, 11, 'CLP', 290000),
    cat('k13', 'BAL-01', 'Balanceo dinámico de rotor en banco', '', null, null, 'CLP', 185000),
    cat('k14', 'ENS-01', 'Ensayos eléctricos (aislación, índice de polarización, surge)', '', null, null, 'CLP', 120000),
    cat('k15', 'TRA-RM-01', 'Traslado de equipo ida y vuelta (Región Metropolitana)', '', null, null, 'CLP', 95000)
  ];
  var VERSION = 8;

  // Maestros: tipos de equipo y marcas (listas cerradas para evitar duplicados como «Bomba sumergible» / «bomba  sumergible»)
  var TIPOS_EQ = ['Bomba sumergible', 'Bomba centrífuga', 'Bomba de drenaje', 'Motor eléctrico', 'Reductor', 'Motorreductor', 'Ventilador centrífugo', 'Ventilador axial', 'Generador'];
  function normN(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); }
  // Arma los maestros desde una lista base más lo que ya existe en equipos y catálogo (sin repetir nombres equivalentes)
  function maestrosDe(equipos, catalogo) {
    var m = { tipos: [], marcas: [] }, n = 0;
    function add(lista, nombre) {
      if (!nombre || nombre === '—' || m[lista].some(function (x) { return normN(x.nombre) === normN(nombre); })) return;
      m[lista].push({ id: (lista === 'tipos' ? 'mt' : 'mm') + (++n), nombre: String(nombre).replace(/\s+/g, ' ').trim() });
    }
    TIPOS_EQ.forEach(function (t) { add('tipos', t); });
    (equipos || []).forEach(function (e) { add('tipos', e.tipo); add('marcas', e.marca); });
    (catalogo || []).forEach(function (k) { add('tipos', k.tipoEquipo); });
    return m;
  }
  // Proveedores ficticios (RUT con dígito verificador válido)
  var PROVEEDORES = [
    { id: 'pv1', razon: 'Rodamientos del Pacífico Ltda.', rut: '76.200.300-7', giro: 'Venta de rodamientos y sellos', contacto: 'Andrea Fuentes', email: 'ventas@rodpacifico.example', telefono: '+56 2 2000 1001' },
    { id: 'pv2', razon: 'Bobinados y Alambres Sur SpA', rut: '77.400.500-5', giro: 'Alambre esmaltado y aislantes', contacto: 'Héctor Lagos', email: 'contacto@alambresur.example', telefono: '+56 41 200 2002' },
    { id: 'pv3', razon: 'Transportes Cordillera S.A.', rut: '78.600.700-3', giro: 'Transporte de carga', contacto: 'Marcela Ríos', email: 'despachos@tcordillera.example', telefono: '+56 9 0000 3003' }
  ];

  var DAY = 864e5;
  function ago(d, h) { return new Date(Date.now() - d * DAY + (h || 0) * 36e5).toISOString(); }

  var UF_DEMO = 39250.5; // valor de la UF ficticio para los datos de demostración
  function seed() {
    function sup(id, nombre, cargo, email, tel) { return { id: id, nombre: nombre, cargo: cargo, email: email, telefono: tel }; }
    var clientes = [
      { id: 'c1', nombre: 'Sanitaria Pehuén S.A.', rut: '96.000.001-3', sector: 'Sanitarias', direccion: 'Av. Los Aromos 1200, Maipú', contacto: 'Andrea Soto', docsExigidos: ['OC'], plantas: [
        { id: 'p1', nombre: 'Planta elevadora La Farfana', direccion: 'Camino La Farfana 3300', comuna: 'Maipú', supervisores: [sup('s1', 'Andrea Soto', 'Jefa de mantención', 'andrea.soto@pehuen.example', '+56 9 1111 0001'), sup('s2', 'Rodrigo Lagos', 'Supervisor eléctrico', 'rlagos@pehuen.example', '+56 9 1111 0002')] },
        { id: 'p2', nombre: 'Pozos de captación', direccion: 'Parcela 12, sector Rinconada', comuna: 'Maipú', supervisores: [sup('s3', 'Héctor Pizarro', 'Supervisor de pozos', 'hpizarro@pehuen.example', '+56 9 1111 0003')] },
        { id: 'p3', nombre: 'Estación de bombeo 1', direccion: 'Av. Pajaritos 8800', comuna: 'Maipú', supervisores: [sup('s4', 'Andrea Soto', 'Jefa de mantención', 'andrea.soto@pehuen.example', '+56 9 1111 0001')] }
      ] },
      { id: 'c2', nombre: 'Minera Cerro Alto SpA', rut: '76.000.002-7', sector: 'Minería', direccion: 'Faena Cerro Alto, km 32 Ruta B-55, Antofagasta', contacto: 'Felipe Araya', docsExigidos: ['OC', 'HES'], plantas: [
        { id: 'p4', nombre: 'Planta concentradora · Chancado', direccion: 'Faena Cerro Alto, km 32 Ruta B-55', comuna: 'Antofagasta', supervisores: [sup('s5', 'Felipe Araya', 'Supervisor de planta', 'faraya@cerroalto.example', '+56 9 2222 0001'), sup('s6', 'Valeria Muñoz', 'Ingeniera de confiabilidad', 'vmunoz@cerroalto.example', '+56 9 2222 0002')] },
        { id: 'p5', nombre: 'Rajo y drenaje', direccion: 'Faena Cerro Alto, rajo norte', comuna: 'Antofagasta', supervisores: [sup('s7', 'Óscar Tapia', 'Supervisor de drenaje', 'otapia@cerroalto.example', '+56 9 2222 0003')] },
        { id: 'p6', nombre: 'Manejo de materiales', direccion: 'Faena Cerro Alto, correas 9 a 14', comuna: 'Antofagasta', supervisores: [sup('s8', 'Felipe Araya', 'Supervisor de planta', 'faraya@cerroalto.example', '+56 9 2222 0001')] }
      ] },
      { id: 'c3', nombre: 'Alimentos Lircay S.A.', rut: '96.000.003-K', sector: 'Industria', direccion: 'Camino Lo Pinto 450, Colina', contacto: 'Camila Herrera', docsExigidos: [], plantas: [
        { id: 'p7', nombre: 'Planta Colina', direccion: 'Camino Lo Pinto 450', comuna: 'Colina', supervisores: [sup('s9', 'Camila Herrera', 'Jefa de ingeniería', 'cherrera@lircay.example', '+56 9 3333 0001'), sup('s10', 'Tomás Reyes', 'Supervisor de producción', 'treyes@lircay.example', '+56 9 3333 0002')] }
      ] }
    ];
    var users = [
      { id: 'u1', nombre: 'Patricio Rojas', rol: 'jefe', cargo: 'Jefe de operaciones', email: 'operaciones@serteacom.cl' },
      { id: 't1', nombre: 'Luis Contreras', rol: 'tecnico', cargo: 'Técnico bobinador', esp: 'Motores y bobinado', email: 'lcontreras@serteacom.cl' },
      { id: 't2', nombre: 'Marcela Fuentes', rol: 'tecnico', cargo: 'Técnica de predictivo', esp: 'Vibraciones, balanceo y alineación', email: 'mfuentes@serteacom.cl' },
      { id: 't3', nombre: 'Jorge Vidal', rol: 'tecnico', cargo: 'Técnico mecánico', esp: 'Bombas, reductores y terreno', email: 'jvidal@serteacom.cl' },
      { id: 'k1', nombre: 'Andrea Soto', rol: 'cliente', clienteId: 'c1', cargo: 'Jefa de mantención', email: 'andrea.soto@pehuen.example' },
      { id: 'k2', nombre: 'Felipe Araya', rol: 'cliente', clienteId: 'c2', cargo: 'Supervisor de planta', email: 'faraya@cerroalto.example' },
      { id: 'k3', nombre: 'Camila Herrera', rol: 'cliente', clienteId: 'c3', cargo: 'Jefa de ingeniería', email: 'cherrera@lircay.example' }
    ];
    var equipos = [
      { id: 'e1', plantaId: 'p1', clienteId: 'c1', tipo: 'Bomba sumergible', marca: 'Marca A', modelo: 'SUB-450', serie: 'SA-88231', potencia: '45 kW', tension: '380 V', tag: 'PE-03-B1', ubicacion: 'Planta elevadora La Farfana' },
      { id: 'e2', plantaId: 'p2', clienteId: 'c1', tipo: 'Bomba sumergible', marca: 'Marca A', modelo: 'SUB-300', serie: 'SA-77410', potencia: '30 kW', tension: '380 V', tag: 'PZ-12', ubicacion: 'Pozo de captación 12' },
      { id: 'e3', plantaId: 'p3', clienteId: 'c1', tipo: 'Motor eléctrico', marca: 'Marca B', modelo: 'M4-250', serie: 'MB-55012', potencia: '110 kW', tension: '380 V', tag: 'EB-01-M2', ubicacion: 'Estación de bombeo 1' },
      { id: 'e4', plantaId: 'p4', clienteId: 'c2', tipo: 'Motor eléctrico', marca: 'Marca C', modelo: 'HV-800', serie: 'MC-20991', potencia: '800 kW', tension: '6,6 kV', tag: 'MO-CH-02', ubicacion: 'Chancado secundario' },
      { id: 'e5', plantaId: 'p5', clienteId: 'c2', tipo: 'Bomba de drenaje', marca: 'Marca D', modelo: 'DR-150', serie: 'DD-41007', potencia: '75 kW', tension: '690 V', tag: 'BD-RJ-05', ubicacion: 'Rajo, nivel 2.980' },
      { id: 'e6', plantaId: 'p6', clienteId: 'c2', tipo: 'Reductor', marca: 'Marca E', modelo: 'PL-3', serie: 'RE-90155', potencia: '—', tension: '—', tag: 'RD-CT-11', ubicacion: 'Correa transportadora 11' },
      { id: 'e7', plantaId: 'p7', clienteId: 'c3', tipo: 'Ventilador centrífugo', marca: 'Marca F', modelo: 'VC-900', serie: 'VF-33104', potencia: '55 kW', tension: '380 V', tag: 'VE-SEC-01', ubicacion: 'Línea de secado' },
      { id: 'e9', plantaId: 'p4', clienteId: 'c2', tipo: 'Motor eléctrico', marca: 'Sin placa', modelo: '—', serie: '', sinSerie: true, tagInterno: 'SRT-2026-00001', potencia: '75 HP', tension: '380 V', tag: '', ubicacion: 'Planta concentradora · Chancado' },
      { id: 'e8', plantaId: 'p7', clienteId: 'c3', tipo: 'Motorreductor', marca: 'Marca G', modelo: 'MR-75', serie: 'MG-10822', potencia: '7,5 kW', tension: '380 V', tag: 'MR-L2-04', ubicacion: 'Línea de envasado 2' }
    ];

    var ots = [];
    var n = 131;
    function H(ot, d, u, a, det) { ot.historial.push({ fecha: ago(d), user: u, accion: a, detalle: det || '' }); }

    // Crea una OT en un estado dado y rellena coherentemente las etapas ya pasadas
    function mk(o) {
      var idx = FLOW.indexOf(o.estado);
      var base = o.dias;
      var ot = {
        id: 'OT-2026-' + String(n++).padStart(4, '0'), clienteId: o.c, solicitanteId: o.k, equipoId: o.e, servicio: o.s,
        modalidad: o.mod || 'taller', prioridad: o.p || 'normal', falla: o.falla, fechaRequerida: ago(base - (o.req || 15)),
        emisoraId: o.em || 'em1', plantaId: equipo(o.e).plantaId, supervisorId: planta(o.c, equipo(o.e).plantaId).supervisores[0].id, docs: docsIni(o.c), adjuntos: o.adj || [], estado: o.estado, tecnicoId: idx >= 1 ? o.t : null, creada: ago(base),
        fechas: { solicitada: ago(base) }, plazoCompromiso: null, diagnostico: null, mediciones: [], repuestos: [], horas: [],
        checklist: (CHECK[o.s] || []).map(function (i) { return { item: i, ok: false }; }), avance: 0, avances: [], fotos: [],
        cotizacion: null, qa: null, despacho: null, evaluacion: null, mensajes: [], historial: [], garantiaHasta: null, facturaId: null, garantiaDe: null, reingresos: []
      };
      if (o.rec) {
        ot.origen = 'recepcion';
        ot.recepcion = { guia: o.rec, fecha: ago(base), foto: null, yaEnTaller: false, garantia: false, user: 'u1' };
        H(ot, base, 'u1', 'Equipo recibido en taller', 'Guía de despacho de ingreso N° ' + o.rec + ' · Servicio: ' + svc(o.s));
      } else H(ot, base, o.k, 'Solicitud creada', 'Servicio: ' + svc(o.s));
      // o.fin: días atrás en que la orden llegó a su estado (para órdenes históricas)
      var step = o.fin != null ? (base - o.fin) / Math.max(idx, 1) : Math.max(base / (idx + 1.5), 0.4);
      var d = base;
      function next() { d = Math.max(d - step, 0.05); return d; }
      if (idx >= 1) { next(); ot.fechas.asignada = ago(d); H(ot, d, 'u1', 'Solicitud aceptada y asignada', 'Técnico: ' + uname(o.t)); }
      if (idx >= 2) { next(); ot.fechas.diagnostico = ago(d); H(ot, d, o.t, o.rec ? 'Inicio de diagnóstico' : 'Equipo recibido e inicio de diagnóstico', o.rec ? 'Equipo ya recibido en taller' : ot.modalidad === 'taller' ? 'Equipo recibido en taller' : 'Visita en terreno'); }
      if (idx >= 3) {
        next(); ot.fechas.cotizacion = ago(d);
        ot.diagnostico = { texto: o.diag || 'Desgaste en rodamientos y sellos; aislación bajo el mínimo recomendado.', causa: o.causa || 'Ingreso de humedad por sello mecánico dañado.', recomendacion: 'Cambio de sellos y rodamientos, secado y barnizado del bobinado.', fecha: ago(d), user: o.t };
        ot.mediciones.push({ param: 'Resistencia de aislación', valor: '0,8', unidad: 'MΩ', etapa: 'Inicial', fecha: ago(d), user: o.t });
        ot.mediciones.push({ param: 'Vibración global', valor: '7,9', unidad: 'mm/s', etapa: 'Inicial', fecha: ago(d), user: o.t });
        ot.repuestos.push({ desc: 'Sello mecánico', cant: 1, fecha: ago(d), user: o.t, tipo: 'estimado' }, { desc: 'Rodamiento 6312', cant: 2, fecha: ago(d), user: o.t, tipo: 'estimado' });
        ot.horas.push({ tecId: o.t, fecha: ago(d), horas: 3, nota: 'Diagnóstico' });
        H(ot, d, o.t, 'Diagnóstico enviado al jefe de operaciones', ot.diagnostico.texto);
      }
      if (idx >= 4) {
        next(); ot.fechas.aprobacion = ago(d);
        var it = function (codigo, desc, cant, unit, pct) { return { codigo: codigo, desc: desc, cant: cant, unit: unit, recargo: !!pct, recargoPct: pct || 0 }; };
        var pl = planta(o.c, ot.plantaId);
        ot.cotizacion = { numero: 'PRE-' + ot.id.slice(-4), fecha: ago(d), moneda: o.uf ? 'UF' : 'CLP', valorUF: o.uf ? UF_DEMO : null, fechaUF: o.uf ? ago(d) : null,
          items: o.uf ? [it('MOT-MT-01', 'Rebobinado motor de media tensión de 250 a 1.000 kW', 1, 310), it('ENS-01', 'Ensayos eléctricos (aislación, índice de polarización, surge)', 1, 3.06), it('', 'Rodamiento 6324 C3', 2, 4.5, 10)]
            : [it('', 'Mano de obra de reparación', 1, o.mo || 680000), it('', 'Sello mecánico', 1, 185000, 10), it('', 'Rodamiento 6312', 2, 42000)],
          plazoDias: o.plazo || 7, garantiaMeses: o.gar || 6, validez: 15, nota: '', formaPago: o.fp || '30', lugarEntrega: pl.direccion + ', ' + pl.comuna, atencionA: pl.supervisores[0].nombre,
          vendedorId: 'u1', emisoraId: ot.emisoraId, cambiosPlazo: [], ultimaReparacion: null };
        H(ot, d, 'u1', 'Presupuesto enviado al cliente', ot.cotizacion.numero + ' · ' + money(total(ot.cotizacion)));
        H(ot, d, 'u1', 'Correo enviado', 'Aviso de presupuesto a ' + uemail(o.k));
      }
      if (idx >= 5) {
        next(); ot.fechas.ejecucion = ago(d); if (!o.sinOC) setDoc(ot, 'OC', 'OC-' + (4500 + n), ago(d));
        ot.cotizacion.respuesta = { aprobada: true, fecha: ago(d), user: o.k, oc: ot.docs.OC.numero };
        ot.plazoCompromiso = new Date(Date.now() - d * DAY + ot.cotizacion.plazoDias * DAY).toISOString();
        H(ot, d, o.k, 'Presupuesto aprobado por el cliente', o.sinOC ? 'Sin OC (el cliente la enviará después)' : 'Orden de compra ' + ot.docs.OC.numero);
        var pct = idx === 5 ? (o.avance || 60) : 100;
        var done = Math.round(ot.checklist.length * pct / 100);
        ot.checklist.forEach(function (c, i) { c.ok = i < done; });
        ot.avance = pct;
        ot.avances.push({ fecha: ago(d - step * 0.4), pct: Math.min(pct, 40), nota: 'Desarme e inspección completados.', user: o.t });
        if (pct > 40) ot.avances.push({ fecha: ago(d - step * 0.7), pct: pct, nota: pct === 100 ? 'Trabajo terminado; pruebas finales conformes.' : 'Cambio de componentes en curso.', user: o.t });
        ot.horas.push({ tecId: o.t, fecha: ago(d - step * 0.5), horas: 8, nota: 'Reparación' });
        ot.fotos.push({ nombre: 'recepcion_placa.jpg', fecha: ago(d), user: o.t }, { nombre: 'desarme_rodamiento.jpg', fecha: ago(d), user: o.t });
        H(ot, d - step * 0.4, o.t, 'Avance registrado', '40%');
      }
      if (idx >= 6) {
        next(); ot.fechas.revision = ago(d);
        ot.repuestos.push({ desc: 'Sello mecánico', cant: 1, fecha: ago(d), user: o.t, tipo: 'usado' }, { desc: 'Rodamiento 6312', cant: 2, fecha: ago(d), user: o.t, tipo: 'usado' });
        ot.mediciones.push({ param: 'Resistencia de aislación', valor: '1.250', unidad: 'MΩ', etapa: 'Final', fecha: ago(d), user: o.t });
        ot.mediciones.push({ param: 'Vibración global', valor: '1,6', unidad: 'mm/s', etapa: 'Final', fecha: ago(d), user: o.t });
        H(ot, d, o.t, 'Trabajo enviado a control de calidad', 'Avance 100%');
      }
      if (idx >= 7) {
        next(); ot.fechas.despacho = ago(d);
        ot.qa = { resultado: 'aprobado', obs: 'Pruebas finales conformes. Informe técnico revisado.', fecha: ago(d), user: 'u1' };
        H(ot, d, 'u1', 'Control de calidad aprobado', ot.qa.obs);
        H(ot, d, 'u1', 'Cliente notificado: equipo listo para entrega', 'Correo a ' + uemail(o.k));
      }
      if (idx >= 8) {
        next(); ot.fechas.coordinado = ago(d);
        ot.despacho = { tipo: 'despacho', fechaPropuesta: ago(d - 2), direccion: client(o.c).direccion, contacto: uname(o.k) + ' · +56 9 0000 0000', user: o.k, fecha: ago(d) };
        H(ot, d, o.k, 'Entrega coordinada por el cliente', 'Despacho a ' + ot.despacho.direccion);
      }
      if (idx >= 9) {
        next(); ot.fechas.entregada = ago(d);
        ot.despacho.guia = 'GD-' + (88000 + n); ot.despacho.transportista = 'Transporte propio'; ot.despacho.fechaEntrega = ago(d);
        if (o.hes) setDoc(ot, 'HES', 'HES-' + (7700 + n), ago(d));
        H(ot, d, 'u1', 'Equipo despachado', 'Guía de despacho ' + ot.despacho.guia);
      }
      if (idx >= 10) {
        next(); ot.fechas.cerrada = ago(d);
        ot.evaluacion = { nota: o.nota || 5, comentario: o.com || 'Buen servicio, dentro de plazo.', fecha: ago(d) };
        ot.garantiaHasta = new Date(Date.now() - d * DAY + (o.gar ? o.gar * 30.4 : 182) * DAY).toISOString();
        H(ot, d, o.k, 'Recepción conforme y cierre', 'Evaluación: ' + ot.evaluacion.nota + '/5');
      }
      (o.msgs || []).forEach(function (m) { ot.mensajes.push({ user: m[0], texto: m[1], interno: !!m[2], fecha: ago(m[3]) }); });
      ots.push(ot);
      return ot;
    }
    // Convierte una OT generada en un cierre sin reparación (sin presupuesto, ejecución ni control de calidad)
    function sinReparar(ot, tipo, motivo) {
      var quitar = ['Presupuesto enviado al cliente', 'Correo enviado', 'Presupuesto aprobado por el cliente', 'Avance registrado', 'Trabajo enviado a control de calidad', 'Control de calidad aprobado', 'Cliente notificado: equipo listo para entrega'];
      ot.historial = ot.historial.filter(function (h) { return quitar.indexOf(h.accion) < 0; });
      ['aprobacion', 'ejecucion', 'revision'].forEach(function (k) { delete ot.fechas[k]; });
      ot.cotizacion = null; ot.plazoCompromiso = null; ot.qa = null; ot.avance = 0; ot.avances = []; ot.garantiaHasta = null;
      ot.checklist.forEach(function (c) { c.ok = false; });
      ot.repuestos = ot.repuestos.filter(function (r) { return r.tipo === 'estimado'; });
      ot.mediciones = ot.mediciones.filter(function (m) { return m.etapa === 'Inicial'; });
      ot.horas = ot.horas.filter(function (h) { return h.nota === 'Diagnóstico'; });
      ot.fotos = []; if (ot.evaluacion) ot.evaluacion.comentario = 'Equipo recibido para su disposición.';
      ot.resultado = tipo; ot.resultadoMotivo = motivo; ot.resultadoFecha = ot.fechas.despacho; ot.resultadoUser = 'u1';
      ot.historial.push({ fecha: ot.fechas.despacho, user: 'u1', accion: tipo === 'baja' ? 'Equipo dado de baja (sin reparación posible)' : 'Equipo devuelto sin reparar', detalle: 'Motivo: ' + motivo + ' · Pasa a coordinación de entrega' });
      ot.historial.sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
      return ot;
    }
    function equipo(id) { return equipos.filter(function (e) { return e.id === id; })[0]; }
    function planta(cid, pid) { return client(cid).plantas.filter(function (p) { return p.id === pid; })[0]; }
    // Documentos del cliente: los que exige para facturar parten pendientes; el resto, «no aplica»
    function docsIni(cid) { var d = {}; DOCS.forEach(function (x) { d[x.k] = { estado: client(cid).docsExigidos.indexOf(x.k) >= 0 ? 'pendiente' : 'noaplica', numero: '', fecha: null, archivo: null }; }); return d; }
    function setDoc(ot, k, numero, fecha) { ot.docs[k] = { estado: 'recibido', numero: numero, fecha: fecha, archivo: null }; }
    function svc(k) { return SERVICIOS.filter(function (s) { return s.k === k; })[0].t; }
    function uname(id) { return users.filter(function (u) { return u.id === id; })[0].nombre; }
    function uemail(id) { return users.filter(function (u) { return u.id === id; })[0].email; }
    function client(id) { return clientes.filter(function (c) { return c.id === id; })[0]; }
    function total(c) { var s = c.items.reduce(function (a, i) { return a + i.cant * i.unit * (1 + (i.recargo ? i.recargoPct / 100 : 0)); }, 0); return Math.round(c.moneda === 'UF' ? s * c.valorUF : s) * 1.19; }
    function money(v) { return '$' + Math.round(v).toLocaleString('es-CL'); }

    mk({ c: 'c3', k: 'k3', e: 'e8', s: 'reductores', estado: 'cerrada', t: 't3', dias: 58, falla: 'Ruido y temperatura alta en el reductor.', nota: 5 });
    mk({ c: 'c1', k: 'k1', e: 'e2', s: 'bombas', estado: 'cerrada', t: 't3', dias: 45, falla: 'Bomba no parte; protección térmica actúa.', nota: 4, com: 'Buen trabajo, se demoró un día más de lo comprometido.' });
    mk({ c: 'c2', em: 'em2', k: 'k2', e: 'e5', s: 'bombas', estado: 'entregada', t: 't3', dias: 20, p: 'alta', falla: 'Baja de caudal y vibración en bomba de drenaje.' });
    mk({ c: 'c1', k: 'k1', e: 'e3', s: 'motores', estado: 'coordinado', sinOC: true, t: 't1', dias: 16, falla: 'Motor con aislación baja tras inundación de sala.' });
    mk({ c: 'c3', k: 'k3', e: 'e7', s: 'ventiladores', estado: 'despacho', t: 't2', dias: 12, falla: 'Vibración excesiva en ventilador de secado.' });
    mk({ c: 'c2', em: 'em2', k: 'k2', e: 'e4', s: 'bobinado', estado: 'revision', t: 't1', dias: 14, p: 'urgente', uf: true, plazo: 12, falla: 'Falla a tierra en motor de media tensión de chancado.', msgs: [['k2', '¿Podemos tener el motor antes del 20? Tenemos detención programada.', false, 9], ['u1', 'Estamos priorizando su motor; le confirmamos fecha tras las pruebas finales.', false, 8.5], ['t1', 'Ojo: surge test con leve asimetría en fase W, revisar antes de entregar.', true, 2]] });
    mk({ c: 'c1', k: 'k1', e: 'e1', s: 'bombas', estado: 'ejecucion', t: 't3', dias: 9, avance: 55, falla: 'Ingreso de agua al motor de la bomba; protección de humedad activa.' });
    mk({ c: 'c3', k: 'k3', e: 'e8', s: 'motores', estado: 'aprobacion', t: 't1', dias: 6, falla: 'Motor del motorreductor se calienta.', mo: 320000 });
    mk({ c: 'c2', em: 'em2', k: 'k2', e: 'e6', s: 'reductores', estado: 'cotizacion', t: 't3', dias: 5, falla: 'Fuga de aceite y ruido en reductor de correa 11.' });
    mk({ c: 'c1', k: 'k1', e: 'e2', s: 'vibraciones', mod: 'terreno', estado: 'diagnostico', t: 't2', dias: 3, falla: 'Solicitamos ruta de vibraciones en pozos de captación.' });
    mk({ c: 'c2', em: 'em2', k: 'k2', e: 'e4', s: 'ensayos', mod: 'terreno', estado: 'asignada', t: 't1', dias: 1.5, falla: 'Ensayos eléctricos preventivos al motor de respaldo.' });
    mk({ c: 'c3', k: 'k3', e: 'e7', s: 'alineacion', mod: 'terreno', estado: 'solicitada', dias: 0.6, p: 'alta', falla: 'Alineación del conjunto motor-ventilador después de cambio de base.', adj: ['foto_base_nueva.jpg'] });
    mk({ c: 'c1', k: 'k1', e: 'e3', s: 'balanceo', estado: 'solicitada', dias: 0.2, falla: 'Vibración en motor tras cambio de acoplamiento.' });
    mk({ c: 'c2', em: 'em2', k: 'k2', e: 'e9', s: 'motores', estado: 'diagnostico', t: 't1', dias: 1, p: 'emergencia', rec: 'GD-55120', falla: 'Motor de chancado llegó sin aviso previo, sin placa legible; no arranca.' });

    // Órdenes históricas ya cerradas (números anteriores a los actuales) para facturación y cobranza
    var nSig = n; n = 101;
    var hist = [
      mk({ c: 'c2', em: 'em2', k: 'k2', e: 'e5', s: 'bombas', estado: 'cerrada', t: 't3', dias: 175, fin: 130, hes: true, falla: 'Bomba de drenaje con caudal bajo.' }),
      mk({ c: 'c2', em: 'em2', k: 'k2', e: 'e4', s: 'ensayos', estado: 'cerrada', t: 't1', dias: 170, fin: 128, hes: true, mo: 450000, falla: 'Ensayos eléctricos anuales al motor de chancado.' }),
      mk({ c: 'c2', em: 'em2', k: 'k2', e: 'e6', s: 'reductores', estado: 'cerrada', t: 't3', dias: 165, fin: 127, hes: true, falla: 'Reductor de correa 11 con ruido en rodamientos.' }),
      mk({ c: 'c1', k: 'k1', e: 'e1', s: 'bombas', estado: 'cerrada', t: 't3', dias: 110, fin: 72, falla: 'Bomba sumergible con consumo elevado.' }),
      mk({ c: 'c3', k: 'k3', e: 'e7', s: 'balanceo', estado: 'cerrada', t: 't2', dias: 80, fin: 45, mo: 290000, falla: 'Vibración en ventilador de secado.' }),
      mk({ c: 'c3', k: 'k3', e: 'e8', s: 'motores', estado: 'cerrada', t: 't1', dias: 78, fin: 43, mo: 260000, falla: 'Motorreductor de envasado con ruido.' }),
      mk({ c: 'c1', k: 'k1', e: 'e3', s: 'motores', estado: 'cerrada', t: 't1', dias: 60, fin: 27, falla: 'Motor de estación de bombeo con temperatura alta.' }),
      mk({ c: 'c3', k: 'k3', e: 'e7', s: 'ventiladores', estado: 'cerrada', t: 't2', dias: 120, fin: 84, gar: 2, falla: 'Cambio de rodamientos del ventilador.' }),
      mk({ c: 'c2', em: 'em2', k: 'k2', e: 'e5', s: 'bombas', estado: 'cerrada', t: 't3', dias: 90, fin: 52, hes: true, falla: 'Mantención preventiva de bomba de drenaje.' }),
      mk({ c: 'c1', k: 'k1', e: 'e2', s: 'bombas', estado: 'cerrada', t: 't3', dias: 40, fin: 12, falla: 'Bomba de pozo 12 con sello dañado.' })
    ];
    // Orden cerrada sin reparación: el equipo se dio de baja y se devolvió al cliente
    sinReparar(mk({ c: 'c1', k: 'k1', e: 'e3', s: 'motores', estado: 'cerrada', t: 't1', dias: 30, fin: 8, falla: 'Motor quemado tras inundación de la sala de bombas.' }), 'baja', 'Estator con daño estructural por inundación y núcleo magnético fundido: no es reparable.');
    n = nSig;

    // Facturas ficticias: una con 3 órdenes y pago parcial vencida hace más de 90 días, una cedida a factoring, una pagada, etc.
    var facturas = [];
    function netoQ(c) { var s = c.items.reduce(function (a, i) { return a + i.cant * i.unit * (1 + (i.recargo ? i.recargoPct / 100 : 0)); }, 0); return Math.round(c.moneda === 'UF' ? s * c.valorUF : s); }
    function docs(lista, k) { return lista.map(function (o) { return o.docs[k] && o.docs[k].estado === 'recibido' ? o.docs[k].numero : ''; }).filter(Boolean).join(', '); }
    function fac(id, numero, em, c, lista, dias, fp, pagos, extra) {
      var nt = lista.reduce(function (a, o) { return a + netoQ(o.cotizacion); }, 0), iva = Math.round(nt * 0.19), diasFP = FORMAS_PAGO.filter(function (p) { return p.k === fp; })[0].dias;
      var f = { id: id, numero: numero, emisoraId: em, clienteId: c, otIds: lista.map(function (o) { return o.id; }), fecha: ago(dias), neto: nt, netoOriginal: nt, ajusteMotivo: '', iva: iva, total: nt + iva,
        formaPago: fp, vence: ago(dias - diasFP), oc: docs(lista, 'OC'), hes: docs(lista, 'HES'), estado: 'emitida', factoring: null, anulacion: null, pagos: [], excepcionDocs: null, user: 'u1', creada: ago(dias) };
      (pagos || []).forEach(function (p) { f.pagos.push({ fecha: ago(p[0]), monto: Math.round(f.total * p[1]), medio: p[2], ref: p[3], user: 'u1', registrado: ago(p[0]) }); });
      Object.keys(extra || {}).forEach(function (k) { f[k] = extra[k]; });
      var pagado = f.pagos.reduce(function (a, p) { return a + p.monto; }, 0);
      f.estado = f.factoring ? 'factoring' : pagado >= f.total ? 'pagada' : pagado > 0 ? 'parcial' : 'emitida';
      var razon = EMISORAS.filter(function (x) { return x.id === em; })[0].razon;
      lista.forEach(function (o) {
        o.facturaId = id;
        H(o, dias, 'u1', 'Factura emitida', 'Factura N° ' + numero + ' de ' + razon + ' · Total ' + money(f.total) + (lista.length > 1 ? ' · incluye ' + f.otIds.join(', ') : ''));
        f.pagos.forEach(function (p) { H(o, (Date.now() - new Date(p.fecha)) / DAY, 'u1', 'Pago registrado', 'Factura N° ' + numero + ' · ' + money(p.monto) + ' · ' + p.medio + ' ' + p.ref); });
        if (f.factoring) H(o, (Date.now() - new Date(f.factoring.fecha)) / DAY, 'u1', 'Factura cedida a factoring', 'Factura N° ' + numero + ' · ' + f.factoring.empresa);
      });
      facturas.push(f);
    }
    fac('fa1', 1001, 'em2', 'c2', hist.slice(0, 3), 125, '30', [[100, 0.4, 'Transferencia', 'TRF-55120']]);
    fac('fa2', 2001, 'em1', 'c1', [hist[3]], 70, '60');
    fac('fa3', 2002, 'em1', 'c3', [hist[4], hist[5]], 40, 'factoring', null, { factoring: { empresa: 'Factoring Andes S.A.', rut: '76.543.210-3', fecha: ago(38), user: 'u1' } });
    fac('fa4', 2003, 'em1', 'c1', [hist[6]], 25, '30');
    fac('fa5', 2004, 'em1', 'c3', [hist[7]], 80, '30', [[48, 1, 'Transferencia', 'TRF-90412']]);
    fac('fa6', 1002, 'em2', 'c2', [hist[8]], 50, '90');

    // Salidas no conformes ficticias
    function nc(num, otId, dias, proceso, origen, tipo, hallazgo, inm, causa, accion, resp, prog, real, verif, eficacia, estado) {
      var o = otId ? ots.filter(function (x) { return x.id === otId; })[0] : null;
      var x = { id: 'NC-2026-' + String(num).padStart(3, '0'), otId: otId, equipoId: o ? o.equipoId : null, fecha: ago(dias), proceso: proceso, origen: origen, tipo: tipo, hallazgo: hallazgo, accionInmediata: inm, causaRaiz: causa, accion: accion,
        responsableId: resp, fechaProgramada: prog == null ? null : ago(prog), fechaReal: real == null ? null : ago(real), verificacion: verif, eficacia: eficacia, estado: estado, user: 'u1', creada: ago(dias),
        historial: [{ fecha: ago(dias), user: 'u1', accion: 'No conformidad registrada', detalle: hallazgo }] };
      if (estado === 'cumplida') x.historial.push({ fecha: ago(real), user: 'u1', accion: 'No conformidad cumplida', detalle: 'Verificación: ' + verif });
      if (o) H(o, dias, 'u1', 'No conformidad registrada', x.id + ' · ' + hallazgo);
      return x;
    }
    var ncs = [
      nc(1, 'OT-2026-0132', 40, 'Despacho', 'reclamo', 'correctiva', 'Cliente reclama entrega un día después del plazo comprometido.', 'Se informó al cliente y se priorizó el despacho.', 'Transporte propio sin reserva previa para la fecha comprometida.', 'Reservar transporte al aprobar el control de calidad.', 'u1', 30, 32, 'Últimas 10 entregas dentro de plazo.', 'eficaz', 'cumplida'),
      nc(2, 'OT-2026-0136', 2, 'Reparación', 'proceso', 'correctiva', 'Surge test con leve asimetría en fase W antes de la entrega.', 'Se detuvo la entrega y se repitió el ensayo.', 'Conexión de cabezales sin torque verificado.', 'Incluir verificación de torque de cabezales en la pauta de bobinado.', 't1', -5, null, '', '', 'encurso'),
      nc(3, null, 25, 'Compras', 'auditoria', 'preventiva', 'Auditoría interna: certificados de calibración del megóhmetro vencidos.', 'Se retiró el instrumento de uso.', '', '', 'u1', 10, null, '', '', 'abierta'),
      nc(4, 'OT-2026-0103', 120, 'Diagnóstico', 'producto', 'mejora', 'Informe técnico sin fotos del desarme.', '', '', '', null, -20, null, '', '', 'abierta')
    ];

    var notifs = [
      { id: 'n1', to: 'u1', otId: ots[11].id, texto: 'Nueva solicitud de Alimentos Lircay S.A.', fecha: ago(0.6), leida: false },
      { id: 'n2', to: 'u1', otId: ots[12].id, texto: 'Nueva solicitud de Sanitaria Pehuén S.A.', fecha: ago(0.2), leida: false },
      { id: 'n3', to: 'u1', otId: ots[5].id, texto: 'Trabajo enviado a control de calidad', fecha: ago(1), leida: false },
      { id: 'n4', to: 't1', otId: ots[10].id, texto: 'Se le asignó una nueva orden de trabajo', fecha: ago(1.2), leida: false },
      { id: 'n5', to: 'k3', otId: ots[7].id, texto: 'Tiene un presupuesto por aprobar', fecha: ago(2), leida: false },
      { id: 'n6', to: 'k3', otId: ots[4].id, texto: 'Su equipo está listo para entrega. Coordine el despacho.', fecha: ago(1.5), leida: false },
      { id: 'n7', to: 'k2', otId: ots[2].id, texto: 'Su equipo fue despachado', fecha: ago(1), leida: false }
    ];
    return { v: VERSION, emisoras: EMISORAS.map(function (x) { return JSON.parse(JSON.stringify(x)); }), clientes: clientes, users: users, equipos: equipos, ots: ots, facturas: facturas, nc: ncs, seqNC: 5, maestros: maestrosDe(equipos, CATALOGO), proveedores: PROVEEDORES.map(function (x) { return JSON.parse(JSON.stringify(x)); }), notifs: notifs, bitacora: [], seq: n, seqTag: 2, catalogo: CATALOGO.map(function (x) { return JSON.parse(JSON.stringify(x)); }), valorUF: { valor: UF_DEMO, fecha: ago(1), user: 'u1' }, creado: new Date().toISOString() };
  }

  return { SERVICIOS: SERVICIOS, CHECK: CHECK, PARAMS: PARAMS, UNITS: UNITS, FLOW: FLOW, ST: ST, DOCS: DOCS, DOC_EST: DOC_EST, CRIT: CRIT, FORMAS_PAGO: FORMAS_PAGO, FAC_EST: FAC_EST, MEDIOS_PAGO: MEDIOS_PAGO, NC_ORIGEN: NC_ORIGEN, NC_TIPO: NC_TIPO, NC_ESTADO: NC_ESTADO, NC_PROCESOS: NC_PROCESOS, CATALOGO: CATALOGO, EMISORAS: EMISORAS, PROVEEDORES: PROVEEDORES, maestrosDe: maestrosDe, VERSION: VERSION, seed: seed };
})();
