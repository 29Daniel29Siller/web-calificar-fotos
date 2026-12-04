import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, collection, addDoc, doc, updateDoc, deleteDoc, onSnapshot, query, orderBy } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// =========================================================================
// CONFIGURACIÓN DE FIREBASE
// =========================================================================
const firebaseConfig = {
    apiKey: "AIzaSyAL-_Sxk1eAXe6U3mU_94pd_nYco7vRmsw",
    authDomain: "calificar-fotos.firebaseapp.com",
    projectId: "calificar-fotos",
    storageBucket: "calificar-fotos.firebasestorage.app",
    messagingSenderId: "353593722607",
    appId: "1:353593722607:web:28aaf4336283d939e9fd1a",
    measurementId: "G-MRDY2SBJDP"
};
// =========================================================================

const CLAVE_ADMIN = "admin123";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const coleccionFotos = collection(db, "fotos");

let usuarioActual = "";
let esAdmin = false;
let fotosEnNube = [];
let panelesAbiertos = new Set();

function obtenerClaveUsuario(nombre) {
    return (nombre || "").trim().toLowerCase().replace(/\./g, '_');
}

const q = query(coleccionFotos, orderBy("creadoEn", "desc"));
onSnapshot(q, (snapshot) => {
    fotosEnNube = snapshot.docs.map(documento => ({
        id: documento.id,
        ...documento.data()
    }));
    renderizarFotos();
}, () => {
    document.getElementById('mensaje-sin-fotos').innerHTML =
        `⚠️ <strong>Error de conexión con Firebase:</strong> Verifica tu configuración o las reglas de Firestore.`;
});

window.iniciarSesion = function() {
    const input = document.getElementById('input-nombre');
    const nombre = input.value.trim();
    if (!nombre) {
        alert("Por favor, escribe tu nombre antes de entrar.");
        return;
    }
    usuarioActual = nombre;
    document.getElementById('nombre-usuario-actual').textContent = usuarioActual;
    document.getElementById('pantalla-inicio').style.display = 'none';
    renderizarFotos();
};

document.getElementById('input-nombre').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') window.iniciarSesion();
});

window.cambiarUsuario = function() {
    document.getElementById('input-nombre').value = "";
    document.getElementById('pantalla-inicio').style.display = 'flex';
};

window.accesoAdmin = function() {
    if (esAdmin) {
        document.getElementById('panel-admin').style.display = 'block';
        return;
    }
    const clave = prompt("Ingresa la contraseña de administrador:");
    if (clave === CLAVE_ADMIN) {
        esAdmin = true;
        document.getElementById('panel-admin').style.display = 'block';
        document.getElementById('btn-toggle-admin').textContent = "👑 Admin Activo";
        renderizarFotos();
    } else if (clave !== null) {
        alert("Contraseña incorrecta.");
    }
};

window.cerrarAdmin = function() {
    esAdmin = false;
    document.getElementById('panel-admin').style.display = 'none';
    document.getElementById('btn-toggle-admin').textContent = "🔒 Modo Administrador";
    renderizarFotos();
};

function comprimirImagen(archivo) {
    return new Promise((resolve) => {
        const lector = new FileReader();
        lector.readAsDataURL(archivo);
        lector.onload = (evento) => {
            const img = new Image();
            img.src = evento.target.result;
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_ANCHO = 700;
                const escala = MAX_ANCHO / img.width;
                canvas.width = img.width > MAX_ANCHO ? MAX_ANCHO : img.width;
                canvas.height = img.width > MAX_ANCHO ? img.height * escala : img.height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', 0.75));
            };
        };
    });
}

window.subirFotosAdmin = async function() {
    const input = document.getElementById('input-fotos-admin');
    const btn = document.getElementById('btn-subir');
    const estado = document.getElementById('estado-subida');
    const archivos = input.files;

    if (archivos.length === 0) {
        alert("Selecciona al menos una imagen.");
        return;
    }

    btn.disabled = true;
    estado.textContent = "Subiendo fotos a la nube, espera un momento...";

    try {
        for (let i = 0; i < archivos.length; i++) {
            const imagenComprimida = await comprimirImagen(archivos[i]);
            await addDoc(coleccionFotos, {
                imagenBase64: imagenComprimida,
                creadoEn: Date.now() + i,
                oculta: false,
                votos: {}
            });
        }
        input.value = "";
        estado.textContent = "¡Fotos publicadas! Ya son visibles para todos.";
    } catch (error) {
        alert("Error al subir: verifica tu configuración de Firebase.");
        console.error(error);
    } finally {
        btn.disabled = false;
    }
};

window.toggleOcultarFoto = async function(idFoto, estadoActualOculta) {
    if (!esAdmin) return;
    const fotoRef = doc(db, "fotos", idFoto);
    await updateDoc(fotoRef, {
        oculta: !estadoActualOculta
    });
};

window.borrarFoto = async function(idFoto) {
    if (confirm("¿Seguro que quieres eliminar esta foto para todos?")) {
        await deleteDoc(doc(db, "fotos", idFoto));
    }
};

window.registrarVoto = async function(idFoto) {
    const claveUsuarioLimpia = obtenerClaveUsuario(usuarioActual);
    if (!claveUsuarioLimpia) {
        alert("Primero ingresa un nombre válido.");
        return;
    }

    const slider = document.getElementById(`rango-${idFoto}`);
    const calificacion = parseInt(slider.value);
    const fotoRef = doc(db, "fotos", idFoto);

    await updateDoc(fotoRef, {
        [`votos.${claveUsuarioLimpia}`]: calificacion
    });

    panelesAbiertos.add(idFoto);
};

window.toggleResultados = function(idFoto) {
    if (panelesAbiertos.has(idFoto)) {
        panelesAbiertos.delete(idFoto);
    } else {
        panelesAbiertos.add(idFoto);
    }
    renderizarFotos();
};

function renderizarFotos() {
    const contenedor = document.getElementById('contenedor-fotos');
    const mensajeVacio = document.getElementById('mensaje-sin-fotos');

    const fotosVisibles = esAdmin
        ? fotosEnNube
        : fotosEnNube.filter(foto => foto.oculta !== true);

    if (fotosVisibles.length === 0) {
        mensajeVacio.style.display = 'block';
        mensajeVacio.textContent = fotosEnNube.length === 0
            ? 'Aún no hay fotos publicadas. El administrador debe cargar imágenes.'
            : 'No hay fotos visibles en este momento.';
        contenedor.innerHTML = '';
        return;
    }

    mensajeVacio.style.display = 'none';
    contenedor.innerHTML = '';

    fotosVisibles.forEach(foto => {
        const estaOculta = foto.oculta === true;
        const diccionarioVotos = foto.votos || {};
        const listaEntradas = Object.entries(diccionarioVotos);
        const totalVotos = listaEntradas.length;
        const suma = listaEntradas.reduce((acc, [_, nota]) => acc + nota, 0);
        const promedio = totalVotos > 0 ? (suma / totalVotos).toFixed(1) : "Sin votos";

        const conteo = Array(10).fill(0);
        listaEntradas.forEach(([_, nota]) => conteo[nota - 1]++);
        const maxFrecuencia = Math.max(...conteo, 1);

        const claveUsuarioLimpia = obtenerClaveUsuario(usuarioActual);
        const miVoto = claveUsuarioLimpia ? diccionarioVotos[claveUsuarioLimpia] : undefined;
        const valorInicial = miVoto !== undefined ? miVoto : 5;

        let barrasHTML = '';
        for (let num = 1; num <= 10; num++) {
            const cantidad = conteo[num - 1];
            const alturaPorcentaje = (cantidad / maxFrecuencia) * 100;
            barrasHTML += `
                <div class="columna-barra" title="${cantidad} voto(s) con nota ${num}">
                    <span style="font-size:0.7rem; color:#334155;">${cantidad > 0 ? cantidad : ''}</span>
                    <div class="barra" style="height: ${alturaPorcentaje}%;"></div>
                    <span class="etiqueta-num">${num}</span>
                </div>
            `;
        }

        let listaVotantesHTML = totalVotos === 0
            ? '<li style="color:#94a3b8;">Nadie ha calificado aún.</li>'
            : listaEntradas.map(([nombre, nota]) => `<li><span>👤 ${nombre}</span> <strong>${nota} / 10</strong></li>`).join('');

        const controlesAdminHTML = esAdmin
            ? `
                <div style="position:absolute; top:10px; right:10px; display:flex; gap:0.4rem; z-index:3;">
                    <button class="btn btn-secundario" onclick="toggleOcultarFoto('${foto.id}', ${estaOculta})">
                        ${estaOculta ? '👁️ Mostrar' : '👁️ Ocultar'}
                    </button>
                    <button class="btn btn-peligro" onclick="borrarFoto('${foto.id}')">🗑️ Borrar</button>
                </div>
              `
            : '';

        const insigniaOcultaHTML = (esAdmin && estaOculta)
            ? `<div style="background:#fef3c7; color:#92400e; padding:0.35rem 0.6rem; border-radius:6px; font-size:0.85rem; margin-bottom:0.6rem; font-weight:600;">🙈 Foto oculta para participantes</div>`
            : '';

        const tarjeta = document.createElement('div');
        tarjeta.className = 'tarjeta-foto';
        if (esAdmin && estaOculta) {
            tarjeta.style.opacity = '0.72';
            tarjeta.style.border = '2px dashed #f59e0b';
        }
        tarjeta.innerHTML = `
            ${controlesAdminHTML}
            <img src="${foto.imagenBase64}" alt="Foto a calificar">
            <div class="cuerpo-tarjeta">
                ${insigniaOcultaHTML}
                <div class="control-voto">
                    <div style="display:flex; justify-content:space-between;">
                        <span>Tu calificación: <strong id="val-${foto.id}">${valorInicial}</strong> / 10</span>
                        ${miVoto !== undefined ? '<small style="color:#16a34a;">✔ Voto guardado</small>' : ''}
                    </div>
                    <div class="fila-rango">
                        <input type="range" id="rango-${foto.id}" min="1" max="10" value="${valorInicial}"
                            oninput="document.getElementById('val-${foto.id}').textContent = this.value">
                        <button class="btn" onclick="registrarVoto('${foto.id}')">${miVoto !== undefined ? 'Actualizar' : 'Votar'}</button>
                    </div>
                </div>

                <button class="btn btn-secundario" onclick="toggleResultados('${foto.id}')">
                    📊 Resultados (${totalVotos} votos • Promedio: ${promedio})
                </button>

                <div class="panel-resultados" style="display: ${panelesAbiertos.has(foto.id) ? 'block' : 'none'};">
                    <strong>Distribución (1 al 10):</strong>
                    <div class="grafica-barras">${barrasHTML}</div>
                    <strong>Personas que calificaron (${totalVotos}):</strong>
                    <ul class="lista-votantes">${listaVotantesHTML}</ul>
                </div>
            </div>
        `;
        contenedor.appendChild(tarjeta);
    });
}