import {
    EditorView,
    keymap,
    lineNumbers,
    highlightActiveLine,
    highlightActiveLineGutter,
    drawSelection,
    rectangularSelection,
    crosshairCursor,
    ViewPlugin,
    Decoration
} from "https://esm.sh/@codemirror/view";

import { EditorState } from "https://esm.sh/@codemirror/state";

import { python } from "https://esm.sh/@codemirror/lang-python";

import { oneDark } from "https://esm.sh/@codemirror/theme-one-dark";

import {
    autocompletion,
    closeBrackets,
    closeBracketsKeymap
} from "https://esm.sh/@codemirror/autocomplete";

import {
    indentWithTab,
    defaultKeymap,
    undo,
    redo,
    history,
    historyKeymap
} from "https://esm.sh/@codemirror/commands";

import {
    bracketMatching,
    foldGutter,
    foldKeymap,
    indentOnInput,
    indentUnit
} from "https://esm.sh/@codemirror/language";

import { completePython } from "./runtime.js";


/* =================================
   JEDI AUTOCOMPLETE
================================= */

async function pythonAutocomplete(context) {
    const word = context.matchBefore(/[\w.]*/);

    if (
        !word ||
        (word.from === word.to && !context.explicit)
    ) {
        return null;
    }

    const code = context.state.doc.toString();

    const line = context.state.doc.lineAt(context.pos);

    const column = context.pos - line.from;

    const results = await completePython(
        code,
        line.number,
        column
    );

    if (!results.length) {
        return null;
    }

    return {
        from: word.from,

        options: results.map(item => ({
            label: item.label,
            type: item.type,
            detail: item.detail
        }))
    };
}


/* =================================
   SMART BACKSPACE
================================= */

const smartBackspace = {
    key: "Backspace",

    run(view) {
        const selection = view.state.selection.main;

        if (!selection.empty) {
            return false;
        }

        const line = view.state.doc.lineAt(
            selection.head
        );

        const beforeCursor = view.state.sliceDoc(
            line.from,
            selection.head
        );

        if (!/^[ \t]+$/.test(beforeCursor)) {
            return false;
        }

        const column = beforeCursor.length;

        const spacesToDelete = column % 4 || 4;

        view.dispatch({
            changes: {
                from: selection.head - spacesToDelete,
                to: selection.head
            }
        });

        return true;
    }
};


/* =================================
   INDENT GUIDES
================================= */

function getIndentDepth(lineText, previousDepth) {
    if (lineText.trim() === "") {
        return previousDepth;
    }

    const indentation = lineText.match(/^[ \t]*/)[0];

    let spaces = 0;

    for (const character of indentation) {
        spaces += character === "\t" ? 4 : 1;
    }

    return Math.floor(spaces / 4);
}


const indentGuides = ViewPlugin.fromClass(
    class {
        constructor(view) {
            this.decorations = this.build(view);
        }

        update(update) {
            if (
                update.docChanged ||
                update.viewportChanged ||
                update.geometryChanged
            ) {
                this.decorations = this.build(update.view);
            }
        }

        build(view) {
            const decorations = [];

            for (const range of view.visibleRanges) {
                const firstLine = view.state.doc.lineAt(
                    range.from
                );

                const lastLine = view.state.doc.lineAt(
                    range.to
                );

                let previousDepth = 0;

                for (
                    let number = firstLine.number;
                    number <= lastLine.number;
                    number++
                ) {
                    const line = view.state.doc.line(number);

                    const depth = getIndentDepth(
                        line.text,
                        previousDepth
                    );

                    if (line.text.trim() !== "") {
                        previousDepth = depth;
                    }

                    if (depth > 0) {
                        decorations.push(
                            Decoration.line({
                                attributes: {
                                    class: "cm-indent-line",
                                    style: `--indent-depth: ${depth};`
                                }
                            }).range(line.from)
                        );
                    }
                }
            }

            return Decoration.set(decorations, true);
        }
    },
    {
        decorations: value => value.decorations
    }
);


/* =================================
   EDITOR CREATION
================================= */

let editorInstance = null;
let editorExtensions = [];
const documentStates = new Map();
let activeDocumentKey = "__initial__";

export function createEditor(parent, onChange, onCursor) {
    if (!parent) {
        throw new Error(
            "Không tìm thấy vùng Editor."
        );
    }

    if (editorInstance) {
        editorInstance.destroy();

        editorInstance = null;
    }

    const startCode = `# PyStudio 2.0

def main():
    print("Hello PyStudio!")

    for i in range(5):
        if i % 2 == 0:
            print(i)

main()
`;

    editorExtensions = [

            /* LINE AND SELECTION */

            lineNumbers(),

            highlightActiveLine(),

            highlightActiveLineGutter(),

            drawSelection(),

            rectangularSelection(),

            crosshairCursor(),


            /* PYTHON LANGUAGE */

            python(),

            oneDark,


            /* INDENTATION */

            indentUnit.of("    "),

            EditorState.tabSize.of(4),

            indentOnInput(),


            /* BRACKET AND FOLDING */

            bracketMatching(),

            closeBrackets(),

            foldGutter(),


            /* JEDI AUTOCOMPLETE */

            autocompletion({
                override: [pythonAutocomplete],

                activateOnTyping: true,

                maxRenderedOptions: 30
            }),


            /* INDENT GUIDES */

            indentGuides,


            /* UNDO / REDO HISTORY */

            history(),

            /* KEYBOARD SHORTCUTS */

            keymap.of([
                ...historyKeymap,
                smartBackspace,

                indentWithTab,

                ...closeBracketsKeymap,

                ...foldKeymap,

                ...defaultKeymap
            ]),


            /* WORD WRAPPING */

            EditorView.lineWrapping,


            /* UPDATE LISTENER */

            EditorView.updateListener.of(update => {

                // Nội dung code thay đổi
                if (update.docChanged && onChange) {
                    onChange(
                        update.state.doc.toString()
                    );
                }


                // Vị trí con trỏ thay đổi
                if (update.selectionSet && onCursor) {
                    const position =
                        update.state.selection.main.head;

                    const line =
                        update.state.doc.lineAt(position);

                    onCursor(
                        line.number,
                        position - line.from + 1
                    );
                }

            })

        ];

    const state = EditorState.create({ doc: startCode, extensions: editorExtensions });

    editorInstance = new EditorView({
        state,
        parent
    });
    documentStates.clear();
    activeDocumentKey = "__initial__";
    documentStates.set(activeDocumentKey, editorInstance.state);

    return editorInstance;
}


/* =================================
   EDITOR API
================================= */

export function getEditor() {
    return editorInstance;
}


export function getCode() {
    if (!editorInstance) {
        return "";
    }

    return editorInstance.state.doc.toString();
}


export function setCode(code) {
    if (!editorInstance) {
        return;
    }

    editorInstance.dispatch({
        changes: {
            from: 0,
            to: editorInstance.state.doc.length,
            insert: String(code)
        }
    });
}

export function undoEditor() {
    if (!editorInstance) return false;
    return undo(editorInstance);
}

export function redoEditor() {
    if (!editorInstance) return false;
    return redo(editorInstance);
}


// Giữ EditorState riêng cho từng file để Undo/Redo không bị trộn lịch sử.
export function setEditorDocument(key, code) {
    if (!editorInstance) return;
    const nextKey = String(key || "__default__");
    documentStates.set(activeDocumentKey, editorInstance.state);
    const savedState = documentStates.get(nextKey);
    if (savedState) {
        editorInstance.setState(savedState);
    } else {
        const freshState = EditorState.create({
            doc: String(code ?? ""),
            extensions: editorExtensions
        });
        editorInstance.setState(freshState);
        documentStates.set(nextKey, freshState);
    }
    activeDocumentKey = nextKey;
    documentStates.set(activeDocumentKey, editorInstance.state);
}
