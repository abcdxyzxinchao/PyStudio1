let pyodide = null;
let loading = null;
let intelligenceReady = false;
let intelligenceLoading = null;
let running = false;

const PYODIDE_VERSION = "0.27.7";
const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

export async function initializeRuntime(onStatus) {
    if (pyodide) return pyodide;
    if (loading) return loading;

    loading = (async () => {
        onStatus?.("Runtime: Loading");
        if (!window.loadPyodide) {
            let script = document.getElementById("pyodide-script");
            if (!script) {
                script = document.createElement("script");
                script.id = "pyodide-script";
                script.src = PYODIDE_URL + "pyodide.js";
                document.head.appendChild(script);
            }
            await new Promise((resolve, reject) => {
                if (window.loadPyodide) return resolve();
                script.addEventListener("load", resolve, { once: true });
                script.addEventListener("error", () => reject(new Error("Không tải được Pyodide từ CDN.")), { once: true });
            });
        }

        pyodide = await window.loadPyodide({ indexURL: PYODIDE_URL });
        onStatus?.("Runtime: Ready");
        return pyodide;
    })();

    try {
        return await loading;
    } catch (error) {
        pyodide = null;
        loading = null;
        onStatus?.("Runtime: Error");
        throw error;
    }
}

export async function initializeIntelligence(onStatus) {
    if (intelligenceReady) return true;
    if (intelligenceLoading) return intelligenceLoading;

    intelligenceLoading = (async () => {
        if (!pyodide) await initializeRuntime(onStatus);
        onStatus?.("Jedi: Loading");
        await pyodide.loadPackage("micropip");
        await pyodide.runPythonAsync(`
import micropip
await micropip.install("jedi")
`);
        pyodide.runPython(`
import jedi, json
def _pystudio_complete(source, line, column):
    try:
        script = jedi.Script(code=source, path="main.py")
        items = script.complete(line=int(line), column=int(column))
        result = []
        for item in items[:80]:
            result.append({
                "label": item.name,
                "type": item.type,
                "detail": item.description
            })
        return json.dumps(result)
    except Exception:
        return "[]"
`);
        intelligenceReady = true;
        onStatus?.("Jedi: Ready");
        return true;
    })();

    try {
        return await intelligenceLoading;
    } catch (error) {
        intelligenceLoading = null;
        intelligenceReady = false;
        throw error;
    }
}

export async function completePython(code, line, column) {
    if (!pyodide || !intelligenceReady) return [];
    try {
        const result = pyodide.globals.get("_pystudio_complete")(
            String(code),
            Number(line),
            Number(column)
        );
        return JSON.parse(result);
    } catch (error) {
        console.warn("Jedi completion:", error);
        return [];
    }
}

export function isPythonRunning() {
    return running;
}

export async function runPython(code) {
    if (!pyodide) throw new Error("Python Runtime chưa sẵn sàng.");
    if (running) throw new Error("Một chương trình Python đang chạy.");

    running = true;
    let output = "";

    pyodide.setStdout({
        batched: text => { output += text; }
    });
    pyodide.setStderr({
        batched: text => { output += text; }
    });

    try {
        await pyodide.runPythonAsync(String(code));
    } catch (error) {
        output += (output && !output.endsWith("\n") ? "\n" : "") + String(error);
    } finally {
        running = false;
        pyodide.setStdout({ batched: () => {} });
        pyodide.setStderr({ batched: () => {} });
    }

    return output;
}
