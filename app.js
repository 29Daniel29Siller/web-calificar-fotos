import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
    getFirestore, collection, addDoc, doc, updateDoc,
    deleteDoc, onSnapshot, query, orderBy, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// CONFIGURACIÓN DE FIREBASE
const firebaseConfig = {
    apiKey: "AIzaSyAL-_Sxk1eAXe6U3mU_94pd_nYco7vRmsw",
    authDomain: "calificar-fotos.firebaseapp.com",
    projectId: "calificar-fotos",
    storageBucket: "calificar-fotos.firebasestorage.app",
    messagingSenderId: "353593722607",
    appId: "1:353593722607:web:28aaf4336283d939e9fd1a",
    measurementId: "G-MRDY2SBJDP"
};

const CLAVE_ADMIN = "admin123";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const coleccionFotos = collection(db, "fotos");

let usuarioActual = "";
let esAdmin = false;
let fotosEnNube = [];
let panelesAbiertos = new Set();
let fotosSeleccionadas = new Set();
let carpetaActiva = "TODAS";

function obtenerClaveUsuario(nombre) {
    return (nombre || "").trim().toLowerCase().replace(/\./g, "_");
}

function obtenerNombreCarpeta(valor) {
    const limpio = (valor || "").trim();
    return limpio || "General";
}

window.cambiarCarpetaActiva = function(nuevaCarpeta) {
    carpetaActiva = nuevaCarpeta;
    fotosSeleccionadas.clear();
    renderizarFotos();
};

window.manejarCambioCarpetaSubida = function(valor) {
    const inputNueva = document.getElementById("input-carpeta-nueva-subida");
    if (!inputNueva) return;

    if (valor === "__NUEVA__") {
        inputNueva.style.display = "inline-block";
        inputNueva.focus();
    } else {
        inputNueva.style.display = "none";
        inputNueva.value = "";
    }
};

function actualizarSelectoresCarpetas(fotosDisponibles) {
    const selectFiltro = document.getElementById("selector-carpeta");
    const selectSubida = document.getElementById("selector-carpeta-subida");
    const inputNuevaSubida = document.getElementById("input-carpeta-nueva-subida");
    const selectRenombrar = document.getElementById("selector-renombrar-carpeta");
    const selectLote = document.getElementById("selector-carpeta-lote");
    const btnRenombrarRapido = document.getElementById("btn-renombrar-rapido");

    const carpetasSet = new Set();
    fotosDisponibles.forEach(foto => {
        carpetasSet.add(obtenerNombreCarpeta(foto.carpeta));
    });

    const carpetasOrdenadas = Array.from(carpetasSet)
        .sort((a, b) => a.localeCompare(b, "es"));

    if (carpetaActiva !== "TODAS" && !carpetasSet.has(carpetaActiva)) {
        carpetaActiva = "TODAS";
    }

    if (selectFiltro) {
        let opcionesFiltroHTML = `
            <option value="TODAS" ${carpetaActiva === "TODAS" ? "selected" : ""}>
                Todas las carpetas (${fotosDisponibles.length})
            </option>
        `;

        carpetasOrdenadas.forEach(carpeta => {
            const cant = fotosDisponibles.filter(
                f => obtenerNombreCarpeta(f.carpeta) === carpeta
            ).length;
            const selected = carpetaActiva === carpeta ? "selected" : "";
            opcionesFiltroHTML += `
                <option value="${carpeta}" ${selected}>
                    📁 ${carpeta} (${cant})
                </option>
            `;
        });

        selectFiltro.innerHTML = opcionesFiltroHTML;
    }

    if (selectSubida) {
        const valorPrevio = selectSubida.value;
        const carpetasConBase = carpetasOrdenadas.length > 0
            ? carpetasOrdenadas
            : ["Primera votación"];

        let opcionesSubida = carpetasConBase.map(carpeta => `
            <option value="${carpeta}">📁 ${carpeta}</option>
        `).join("");
        opcionesSubida += `<option value="__NUEVA__">➕ Nueva carpeta...</option>`;
        selectSubida.innerHTML = opcionesSubida;

        if (valorPrevio === "__NUEVA__") {
            selectSubida.value = "__NUEVA__";
            if (inputNuevaSubida) inputNuevaSubida.style.display = "inline-block";
        } else if (valorPrevio && carpetasConBase.includes(valorPrevio)) {
            selectSubida.value = valorPrevio;
            if (inputNuevaSubida) inputNuevaSubida.style.display = "none";
        } else if (carpetaActiva !== "TODAS" && carpetasConBase.includes(carpetaActiva)) {
            selectSubida.value = carpetaActiva;
            if (inputNuevaSubida) inputNuevaSubida.style.display = "none";
        } else {
            selectSubida.value = carpetasConBase[0];
            if (inputNuevaSubida) inputNuevaSubida.style.display = "none";
        }
    }

    if (selectRenombrar) {
        const carpetaPreseleccionada = (carpetaActiva !== "TODAS" && carpetasSet.has(carpetaActiva))
            ? carpetaActiva
            : (carpetasOrdenadas[0] || "");

        selectRenombrar.innerHTML = carpetasOrdenadas.length === 0
            ? `<option value="">Sin carpetas disponibles</option>`
            : carpetasOrdenadas.map(carpeta => `
                <option value="${carpeta}" ${carpeta === carpetaPreseleccionada ? "selected" : ""}>
                    📁 ${carpeta}
                </option>
            `).join("");
    }

    if (selectLote) {
        const valorAnterior = selectLote.value;
        let opcionesLote = carpetasOrdenadas.map(carpeta => `
            <option value="${carpeta}">📁 ${carpeta}</option>
        `).join("");
        opcionesLote += `<option value="__NUEVA__">➕ Nueva carpeta...</option>`;
        selectLote.innerHTML = opcionesLote;

        if (valorAnterior && Array.from(selectLote.options).some(o => o.value === valorAnterior)) {
            selectLote.value = valorAnterior;
        }
    }

    if (btnRenombrarRapido) {
        const hayCarpetas = carpetasOrdenadas.length > 0;
        btnRenombrarRapido.style.display = (esAdmin && hayCarpetas) ? "inline-flex" : "none";
    }
}

function actualizarBarraLote(fotosVisibles) {
    const barraLote = document.getElementById("barra-acciones-lote");
    const contador = document.getElementById("contador-seleccionadas");
    const btnOcultar = document.getElementById("btn-ocultar-lote");
    const btnMover = document.getElementById("btn-mover-lote");
    const btnBorrar = document.getElementById("btn-borrar-lote");

    if (!barraLote) return;

    if (!esAdmin) {
        barraLote.style.display = "none";
        return;
    }

    const idsVisibles = new Set(fotosVisibles.map(f => f.id));
    Array.from(fotosSeleccionadas).forEach(id => {
        if (!idsVisibles.has(id)) {
            fotosSeleccionadas.delete(id);
        }
    });

    barraLote.style.display = "flex";
    const cantidad = fotosSeleccionadas.size;

    if (contador) {
        contador.textContent = `${cantidad} foto(s) seleccionada(s)`;
    }
    if (btnOcultar) {
        btnOcultar.disabled = cantidad === 0;
    }
    if (btnMover) {
        btnMover.disabled = cantidad === 0;
    }
    if (btnBorrar) {
        btnBorrar.disabled = cantidad === 0;
    }
}

window.toggleSeleccionFoto = function(idFoto, marcada) {
    if (!esAdmin) return;
    if (marcada) {
        fotosSeleccionadas.add(idFoto);
    } else {
        fotosSeleccionadas.delete(idFoto);
    }
    renderizarFotos();
};

window.seleccionarTodasVisibles = function() {
    if (!esAdmin) return;
    const fotosPorVisibilidad = fotosEnNube;
    const fotosVisibles = carpetaActiva === "TODAS"
        ? fotosPorVisibilidad
        : fotosPorVisibilidad.filter(
            foto => obtenerNombreCarpeta(foto.carpeta) === carpetaActiva
        );

    fotosSeleccionadas = new Set(fotosVisibles.map(f => f.id));
    renderizarFotos();
};

window.limpiarSeleccionFotos = function() {
    fotosSeleccionadas.clear();
    renderizarFotos();
};

window.ocultarSeleccionadas = async function() {
    if (!esAdmin) return;
    const ids = Array.from(fotosSeleccionadas);
    if (ids.length === 0) {
        alert("Selecciona al menos una foto para ocultar.");
        return;
    }

    const btnOcultar = document.getElementById("btn-ocultar-lote");
    const btnMover = document.getElementById("btn-mover-lote");
    const btnBorrar = document.getElementById("btn-borrar-lote");
    if (btnOcultar) btnOcultar.disabled = true;
    if (btnMover) btnMover.disabled = true;
    if (btnBorrar) btnBorrar.disabled = true;

    try {
        const batch = writeBatch(db);
        ids.forEach(idFoto => {
            const refFoto = doc(db, "fotos", idFoto);
            batch.update(refFoto, { oculta: true });
        });
        await batch.commit();

        fotosSeleccionadas.clear();
        renderizarFotos();
    } catch (error) {
        alert("No se pudieron ocultar las fotos seleccionadas. Revisa tu conexión con Firebase.");
        console.error(error);
    } finally {
        if (btnOcultar) btnOcultar.disabled = false;
        if (btnMover) btnMover.disabled = false;
        if (btnBorrar) btnBorrar.disabled = false;
    }
};

window.moverSeleccionadasACarpeta = async function() {
    if (!esAdmin) return;
    const ids = Array.from(fotosSeleccionadas);
    if (ids.length === 0) {
        alert("Selecciona al menos una foto primero.");
        return;
    }

    const selectLote = document.getElementById("selector-carpeta-lote");
    let carpetaDestino = selectLote ? selectLote.value : "";

    if (carpetaDestino === "__NUEVA__") {
        const escrita = prompt("Escribe el nombre de la carpeta destino para las fotos seleccionadas:");
        if (escrita === null) return;
        carpetaDestino = escrita;
    }

    const destinoLimpio = obtenerNombreCarpeta(carpetaDestino);
    if (!destinoLimpio) {
        alert("Escribe un nombre válido para la carpeta.");
        return;
    }

    const btnOcultar = document.getElementById("btn-ocultar-lote");
    const btnMover = document.getElementById("btn-mover-lote");
    const btnBorrar = document.getElementById("btn-borrar-lote");
    if (btnOcultar) btnOcultar.disabled = true;
    if (btnMover) btnMover.disabled = true;
    if (btnBorrar) btnBorrar.disabled = true;

    try {
        const batch = writeBatch(db);
        ids.forEach(idFoto => {
            const refFoto = doc(db, "fotos", idFoto);
            batch.update(refFoto, { carpeta: destinoLimpio });
        });
        await batch.commit();

        fotosSeleccionadas.clear();
        carpetaActiva = destinoLimpio;
        renderizarFotos();
    } catch (error) {
        alert("No se pudieron mover las fotos seleccionadas. Revisa tu conexión con Firebase.");
        console.error(error);
    } finally {
        if (btnOcultar) btnOcultar.disabled = false;
        if (btnMover) btnMover.disabled = false;
        if (btnBorrar) btnBorrar.disabled = false;
    }
};

window.borrarSeleccionadas = async function() {
    if (!esAdmin) return;
    const ids = Array.from(fotosSeleccionadas);
    if (ids.length === 0) {
        alert("Selecciona al menos una foto para eliminar.");
        return;
    }

    const confirmar = confirm(
        `¿Seguro que quieres eliminar ${ids.length} foto(s) seleccionada(s) para todos? Esta acción no se puede deshacer.`
    );
    if (!confirmar) return;

    const btnOcultar = document.getElementById("btn-ocultar-lote");
    const btnMover = document.getElementById("btn-mover-lote");
    const btnBorrar = document.getElementById("btn-borrar-lote");
    if (btnOcultar) btnOcultar.disabled = true;
    if (btnMover) btnMover.disabled = true;
    if (btnBorrar) btnBorrar.disabled = true;

    try {
        const batch = writeBatch(db);
        ids.forEach(idFoto => {
            const refFoto = doc(db, "fotos", idFoto);
            batch.delete(refFoto);
        });
        await batch.commit();

        ids.forEach(id => panelesAbiertos.delete(id));
        fotosSeleccionadas.clear();
        renderizarFotos();
    } catch (error) {
        alert("No se pudieron eliminar las fotos seleccionadas. Revisa tu conexión con Firebase.");
        console.error(error);
    } finally {
        if (btnOcultar) btnOcultar.disabled = false;
        if (btnMover) btnMover.disabled = false;
        if (btnBorrar) btnBorrar.disabled = false;
    }
};

async function renombrarCarpetaEnFirestore(carpetaOrigen, carpetaNueva) {
    const origenLimpio = obtenerNombreCarpeta(carpetaOrigen);
    const destinoLimpio = obtenerNombreCarpeta(carpetaNueva);

    if (!destinoLimpio) {
        alert("Escribe un nombre válido para la carpeta.");
        return;
    }

    if (origenLimpio === destinoLimpio) {
        alert("El nuevo nombre es igual al actual.");
        return;
    }

    const fotosAfectadas = fotosEnNube.filter(
        f => obtenerNombreCarpeta(f.carpeta) === origenLimpio
    );

    if (fotosAfectadas.length === 0) {
        alert("No se encontraron fotos en esa carpeta.");
        return;
    }

    const batch = writeBatch(db);
    fotosAfectadas.forEach(foto => {
        const refFoto = doc(db, "fotos", foto.id);
        batch.update(refFoto, { carpeta: destinoLimpio });
    });

    await batch.commit();
    carpetaActiva = destinoLimpio;
    renderizarFotos();
}

window.renombrarCarpetaAdmin = async function() {
    if (!esAdmin) return;
    const selectCarpeta = document.getElementById("selector-renombrar-carpeta");
    const inputNuevo = document.getElementById("input-nuevo-nombre-carpeta");
    const btn = document.getElementById("btn-renombrar-carpeta");

    const carpetaOrigen = selectCarpeta ? selectCarpeta.value : "";
    const carpetaNueva = inputNuevo ? inputNuevo.value : "";

    if (!carpetaOrigen) {
        alert("Selecciona una carpeta para cambiarle el nombre.");
        return;
    }

    if (btn) btn.disabled = true;
    try {
        await renombrarCarpetaEnFirestore(carpetaOrigen, carpetaNueva);
        if (inputNuevo) inputNuevo.value = "";
    } catch (error) {
        alert("No se pudo renombrar la carpeta. Revisa tu conexión con Firebase.");
        console.error(error);
    } finally {
        if (btn) btn.disabled = false;
    }
};

window.renombrarCarpetaRapido = async function() {
    if (!esAdmin) return;
    const selectFiltro = document.getElementById("selector-carpeta");
    const carpetaActual = (carpetaActiva !== "TODAS")
        ? carpetaActiva
        : (selectFiltro?.options[1]?.value || "");

    if (!carpetaActual) {
        alert("No hay carpetas para renombrar.");
        return;
    }

    const nuevoNombre = prompt(
        `Escribe el nuevo nombre para la carpeta "${carpetaActual}":`,
        carpetaActual
    );

    if (nuevoNombre === null) return;

    try {
        await renombrarCarpetaEnFirestore(carpetaActual, nuevoNombre);
    } catch (error) {
        alert("No se pudo renombrar la carpeta. Revisa tu conexión con Firebase.");
        console.error(error);
    }
};

// ACTUALIZACIÓN EN TIEMPO REAL
const q = query(coleccionFotos, orderBy("creadoEn", "desc"));

onSnapshot(q, (snapshot) => {
    fotosEnNube = snapshot.docs.map(documento => ({
        id: documento.id,
        ...documento.data()
    }));

    renderizarFotos();
}, () => {
    document.getElementById("mensaje-sin-fotos").innerHTML =
        `⚠️ <strong>Error de conexión con Firebase:</strong>
        Verifica tu configuración o las reglas de Firestore.`;
});

// INICIAR SESIÓN
window.iniciarSesion = function() {
    const input = document.getElementById("input-nombre");
    const nombre = input.value.trim();

    if (!nombre) {
        alert("Por favor, escribe tu nombre antes de entrar.");
        return;
    }

    usuarioActual = nombre;
    document.getElementById("nombre-usuario-actual").textContent = usuarioActual;
    document.getElementById("pantalla-inicio").style.display = "none";
    renderizarFotos();
};

document.getElementById("input-nombre").addEventListener("keypress", (e) => {
    if (e.key === "Enter") {
        window.iniciarSesion();
    }
});

// CAMBIAR USUARIO
window.cambiarUsuario = function() {
    document.getElementById("input-nombre").value = "";
    document.getElementById("pantalla-inicio").style.display = "flex";
};

// ACCESO ADMINISTRADOR
window.accesoAdmin = function() {
    if (esAdmin) {
        document.getElementById("panel-admin").style.display = "block";
        actualizarSelectoresCarpetas(fotosEnNube);
        renderizarFotos();
        return;
    }

    const clave = prompt("Ingresa la contraseña de administrador:");

    if (clave === CLAVE_ADMIN) {
        esAdmin = true;
        document.getElementById("panel-admin").style.display = "block";
        document.getElementById("btn-toggle-admin").textContent = "👑 Admin Activo";
        renderizarFotos();
    } else if (clave !== null) {
        alert("Contraseña incorrecta.");
    }
};

// CERRAR MODO ADMINISTRADOR
window.cerrarAdmin = function() {
    esAdmin = false;
    fotosSeleccionadas.clear();
    document.getElementById("panel-admin").style.display = "none";
    document.getElementById("btn-toggle-admin").textContent = "🔒 Modo Administrador";
    renderizarFotos();
};

// COMPRIMIR IMÁGENES
function comprimirImagen(archivo) {
    return new Promise((resolve) => {
        const lector = new FileReader();
        lector.readAsDataURL(archivo);

        lector.onload = (evento) => {
            const img = new Image();
            img.src = evento.target.result;

            img.onload = () => {
                const canvas = document.createElement("canvas");
                const MAX_ANCHO = 700;
                const escala = MAX_ANCHO / img.width;

                canvas.width = img.width > MAX_ANCHO ? MAX_ANCHO : img.width;
                canvas.height = img.width > MAX_ANCHO ? img.height * escala : img.height;

                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                resolve(canvas.toDataURL("image/jpeg", 0.75));
            };
        };
    });
}

// SUBIR FOTOS COMO ADMINISTRADOR
window.subirFotosAdmin = async function() {
    const input = document.getElementById("input-fotos-admin");
    const selectSubida = document.getElementById("selector-carpeta-subida");
    const inputNuevaSubida = document.getElementById("input-carpeta-nueva-subida");
    const btn = document.getElementById("btn-subir");
    const estado = document.getElementById("estado-subida");
    const archivos = input.files;

    if (archivos.length === 0) {
        alert("Selecciona al menos una imagen.");
        return;
    }

    if (selectSubida?.value === "__NUEVA__" && !inputNuevaSubida?.value.trim()) {
        alert("Escribe el nombre de la nueva carpeta antes de publicar.");
        inputNuevaSubida?.focus();
        return;
    }

    let carpetaElegida = selectSubida ? selectSubida.value : "General";
    if (carpetaElegida === "__NUEVA__") {
        carpetaElegida = inputNuevaSubida ? inputNuevaSubida.value : "";
    }

    const carpetaDestino = obtenerNombreCarpeta(carpetaElegida);

    btn.disabled = true;
    estado.textContent = `Subiendo fotos a "${carpetaDestino}", espera un momento...`;

    try {
        for (let i = 0; i < archivos.length; i++) {
            const imagenComprimida = await comprimirImagen(archivos[i]);

            await addDoc(coleccionFotos, {
                imagenBase64: imagenComprimida,
                creadoEn: Date.now() + i,
                carpeta: carpetaDestino,
                oculta: false,
                votos: {}
            });
        }

        input.value = "";
        if (inputNuevaSubida) {
            inputNuevaSubida.value = "";
            inputNuevaSubida.style.display = "none";
        }
        carpetaActiva = carpetaDestino;
        estado.textContent = `¡Fotos publicadas en "${carpetaDestino}"!`;
    } catch (error) {
        alert("Error al subir: verifica tu configuración de Firebase.");
        console.error(error);
    } finally {
        btn.disabled = false;
    }
};

// OCULTAR O MOSTRAR FOTOS (SOLO ADMIN)
window.toggleOcultarFoto = async function(idFoto, estadoActualOculta) {
    if (!esAdmin) return;

    const fotoRef = doc(db, "fotos", idFoto);
    await updateDoc(fotoRef, {
        oculta: !estadoActualOculta
    });
};

// MOVER FOTO INDIVIDUAL A OTRA CARPETA (SOLO ADMIN)
window.moverFotoACarpeta = async function(idFoto, carpetaElegida) {
    if (!esAdmin) return;

    let carpetaDestino = carpetaElegida;

    if (carpetaElegida === "__NUEVA__") {
        const escrita = prompt("Escribe el nombre de la carpeta destino:");
        if (escrita === null) {
            renderizarFotos();
            return;
        }
        carpetaDestino = escrita;
    }

    const destinoLimpio = obtenerNombreCarpeta(carpetaDestino);
    const fotoRef = doc(db, "fotos", idFoto);

    await updateDoc(fotoRef, {
        carpeta: destinoLimpio
    });

    carpetaActiva = destinoLimpio;
    renderizarFotos();
};

// BORRAR FOTOS
window.borrarFoto = async function(idFoto) {
    if (confirm("¿Seguro que quieres eliminar esta foto para todos?")) {
        await deleteDoc(doc(db, "fotos", idFoto));
    }
};

// REGISTRAR VOTO
window.registrarVoto = async function(idFoto) {
    const claveUsuarioLimpia = obtenerClaveUsuario(usuarioActual);

    if (!claveUsuarioLimpia) {
        alert("Primero ingresa un nombre válido.");
        return;
    }

    const foto = fotosEnNube.find(f => f.id === idFoto);
    if (!esAdmin && foto?.oculta === true) {
        alert("Esta fotografía no está disponible.");
        return;
    }

    const slider = document.getElementById(`rango-${idFoto}`);
    if (!slider) return;

    const calificacion = parseInt(slider.value);
    const fotoRef = doc(db, "fotos", idFoto);

    await updateDoc(fotoRef, {
        [`votos.${claveUsuarioLimpia}`]: calificacion
    });

    panelesAbiertos.add(idFoto);
};

// MOSTRAR U OCULTAR RESULTADOS
window.toggleResultados = function(idFoto) {
    if (panelesAbiertos.has(idFoto)) {
        panelesAbiertos.delete(idFoto);
    } else {
        panelesAbiertos.add(idFoto);
    }
    renderizarFotos();
};

// ============================================================
// RENDERIZAR GALERÍA
// ============================================================
function renderizarFotos() {
    const contenedor = document.getElementById("contenedor-fotos");
    const mensajeVacio = document.getElementById("mensaje-sin-fotos");
    const contadorCarpeta = document.getElementById("contador-carpeta");

    // Usuarios normales NO ven fotos ocultas; el admin sí las ve todas
    const fotosPorVisibilidad = esAdmin
        ? fotosEnNube
        : fotosEnNube.filter(foto => foto.oculta !== true);

    actualizarSelectoresCarpetas(fotosPorVisibilidad);

    const fotosVisibles = carpetaActiva === "TODAS"
        ? fotosPorVisibilidad
        : fotosPorVisibilidad.filter(
            foto => obtenerNombreCarpeta(foto.carpeta) === carpetaActiva
        );

    actualizarBarraLote(fotosVisibles);

    if (contadorCarpeta) {
        contadorCarpeta.textContent = carpetaActiva === "TODAS"
            ? `${fotosVisibles.length} foto(s) en total`
            : `${fotosVisibles.length} foto(s) en "${carpetaActiva}"`;
    }

    if (fotosVisibles.length === 0) {
        mensajeVacio.style.display = "block";

        if (fotosEnNube.length === 0) {
            mensajeVacio.textContent =
                "Aún no hay fotos publicadas. El administrador debe cargar imágenes.";
        } else if (carpetaActiva !== "TODAS") {
            mensajeVacio.textContent =
                `No hay fotos disponibles en la carpeta "${carpetaActiva}".`;
        } else {
            mensajeVacio.textContent =
                "No hay fotos visibles en este momento.";
        }

        contenedor.innerHTML = "";
        return;
    }

    mensajeVacio.style.display = "none";
    contenedor.innerHTML = "";

    const todasLasCarpetas = Array.from(
        new Set(fotosEnNube.map(f => obtenerNombreCarpeta(f.carpeta)))
    ).sort((a, b) => a.localeCompare(b, "es"));

    fotosVisibles.forEach(foto => {
        const estaOculta = foto.oculta === true;
        const estaSeleccionada = fotosSeleccionadas.has(foto.id);
        const nombreCarpeta = obtenerNombreCarpeta(foto.carpeta);
        const diccionarioVotos = foto.votos || {};
        const listaEntradas = Object.entries(diccionarioVotos);
        const totalVotos = listaEntradas.length;

        const suma = listaEntradas.reduce((acc, [_, nota]) => acc + nota, 0);
        const promedio = totalVotos > 0
            ? (suma / totalVotos).toFixed(1)
            : "Sin votos";

        const conteo = Array(10).fill(0);
        listaEntradas.forEach(([_, nota]) => {
            conteo[nota - 1]++;
        });
        const maxFrecuencia = Math.max(...conteo, 1);

        const claveUsuarioLimpia = obtenerClaveUsuario(usuarioActual);
        const miVoto = claveUsuarioLimpia
            ? diccionarioVotos[claveUsuarioLimpia]
            : undefined;
        const valorInicial = miVoto !== undefined ? miVoto : 5;

        let barrasHTML = "";
        for (let num = 1; num <= 10; num++) {
            const cantidad = conteo[num - 1];
            const alturaPorcentaje = (cantidad / maxFrecuencia) * 100;

            barrasHTML += `
                <div class="columna-barra"
                     title="${cantidad} voto(s) con nota ${num}">
                    <span style="font-size:0.7rem; color:#334155;">
                        ${cantidad > 0 ? cantidad : ""}
                    </span>
                    <div class="barra" style="height: ${alturaPorcentaje}%;"></div>
                    <span class="etiqueta-num">${num}</span>
                </div>
            `;
        }

        let listaVotantesHTML = totalVotos === 0
            ? '<li style="color:#94a3b8;">Nadie ha calificado aún.</li>'
            : listaEntradas.map(([nombre, nota]) => `
                <li>
                    <span>👤 ${nombre}</span>
                    <strong>${nota} / 10</strong>
                </li>
            `).join("");

        const checkboxAdminHTML = esAdmin
            ? `
                <label style="position:absolute; top:10px; left:10px; z-index:3; background:rgba(255,255,255,0.92); padding:0.28rem 0.5rem; border-radius:6px; border:1px solid #cbd5e1; display:inline-flex; align-items:center; gap:0.35rem; font-size:0.78rem; font-weight:600; cursor:pointer;">
                    <input
                        type="checkbox"
                        ${estaSeleccionada ? "checked" : ""}
                        onchange="toggleSeleccionFoto('${foto.id}', this.checked)"
                    >
                    Seleccionar
                </label>
            `
            : "";

        const controlesAdminHTML = esAdmin
            ? `
                <div class="controles-admin-foto">
                    <button class="btn btn-secundario"
                        onclick="toggleOcultarFoto('${foto.id}', ${estaOculta})">
                        ${estaOculta ? "👁️ Mostrar" : "👁️ Ocultar"}
                    </button>
                    <button class="btn btn-peligro"
                        onclick="borrarFoto('${foto.id}')">
                        🗑️ Borrar
                    </button>
                </div>
            `
            : "";

        const insigniaOcultaHTML = (esAdmin && estaOculta)
            ? `
                <div class="insignia-foto-oculta">
                    👁️ Foto oculta para participantes
                </div>
            `
            : "";

        const selectorMoverCarpetaHTML = esAdmin
            ? `
                <div style="display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap; margin-bottom:0.45rem;">
                    <label for="mover-${foto.id}" style="font-size:0.78rem; color:#475569; font-weight:600;">
                        Mover a:
                    </label>
                    <select
                        id="mover-${foto.id}"
                        onchange="moverFotoACarpeta('${foto.id}', this.value)"
                        style="padding:0.25rem 0.5rem; border-radius:6px; border:1px solid #cbd5e1; font-size:0.8rem; background:#ffffff;"
                    >
                        ${todasLasCarpetas.map(c => `
                            <option value="${c}" ${c === nombreCarpeta ? "selected" : ""}>${c}</option>
                        `).join("")}
                        <option value="__NUEVA__">➕ Nueva carpeta...</option>
                    </select>
                </div>
            `
            : "";

        const tarjeta = document.createElement("div");
        tarjeta.className = "tarjeta-foto";

        if (esAdmin && estaSeleccionada) {
            tarjeta.style.outline = "3px solid var(--primario)";
        } else if (esAdmin && estaOculta) {
            tarjeta.style.opacity = "0.78";
            tarjeta.style.border = "2px dashed #f59e0b";
        }

        tarjeta.innerHTML = `
            ${checkboxAdminHTML}
            ${controlesAdminHTML}
            <img src="${foto.imagenBase64}" alt="Foto a calificar">
            <div class="cuerpo-tarjeta">
                <div style="margin-bottom: 0.45rem;">
                    <span style="
                        display:inline-block;
                        background:#eff6ff;
                        color:#1d4ed8;
                        font-size:0.78rem;
                        font-weight:600;
                        padding:0.2rem 0.55rem;
                        border-radius:999px;
                    ">
                        📁 ${nombreCarpeta}
                    </span>
                </div>

                ${selectorMoverCarpetaHTML}
                ${insigniaOcultaHTML}

                <div class="control-voto">
                    <div style="display:flex; justify-content:space-between;">
                        <span>
                            Tu calificación:
                            <strong id="val-${foto.id}">${valorInicial}</strong> / 10
                        </span>
                        ${miVoto !== undefined
                            ? '<small style="color:#16a34a;">✔ Voto guardado</small>'
                            : ""
                        }
                    </div>

                    <div class="fila-rango">
                        <input
                            type="range"
                            id="rango-${foto.id}"
                            min="1"
                            max="10"
                            value="${valorInicial}"
                            oninput="document.getElementById('val-${foto.id}').textContent = this.value"
                        >
                        <button class="btn"
                            onclick="registrarVoto('${foto.id}')">
                            ${miVoto !== undefined ? "Actualizar" : "Votar"}
                        </button>
                    </div>
                </div>

                <button class="btn btn-secundario"
                    onclick="toggleResultados('${foto.id}')">
                    📊 Resultados (${totalVotos} votos • Promedio: ${promedio})
                </button>

                <div class="panel-resultados"
                    style="display: ${panelesAbiertos.has(foto.id) ? "block" : "none"};">
                    <strong>Distribución (1 al 10):</strong>
                    <div class="grafica-barras">
                        ${barrasHTML}
                    </div>
                    <strong>Personas que calificaron (${totalVotos}):</strong>
                    <ul class="lista-votantes">
                        ${listaVotantesHTML}
                    </ul>
                </div>
            </div>
        `;

        contenedor.appendChild(tarjeta);
    });
}