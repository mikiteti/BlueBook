import { getUrl, key, parseHotkey, saveState } from "../editor/assets.js";
import newCommands from "../state/commands.js";
import AttachmentEditor from "../state/editAttachments.js";
import initFuzzyFinders from "./fuzzyFinders.js";

class UI {
    constructor(state = window.state) {
        this.state = state;
        window.UI = this;

        this.fuzzyFinder = document.querySelector("#fuzzyFinder");
        this.attachments = document.querySelector("#attachments");
        this.attachmentEditor = document.querySelector("#attachmentEditor");
        this.modalBg = document.querySelector("#modalBg");
        this.alerts = document.querySelector("#alerts");
        this.prompts = document.querySelector("#prompts");
        this.tooltip = document.querySelector("#tooltip");
        this.modalBg.addEventListener("click", () => {
            console.log("closing modal");
            if (this.focus === this.attachmentEditor) this.state.editedAttachment.finishEditing();
            else this.closeModal();
        });

        document.querySelector("#closeButton").addEventListener("click", () => {
            this.state.editedAttachment?.finishEditing();
        });

        this.state.commands = newCommands(this.state).map((e, f) => ({ ...e, id: f + 1 }));
        this.state.getFiles().then(() => {
            this.fuzzyFinders = initFuzzyFinders(this.state);

            if (this.state.note_url != undefined && this.state.files.find(e => e.url == this.state.note_url).content) {
                console.log({ note_url: this.state.note_url });
                console.log(this.state.files.find(e => e.url == this.state.note_url));
                this.state.newEditor(this.state.files.find(e => e.url == this.state.note_url));
            } else this.state.newEditor(this.state.systemFiles.find(e => e.id === "welcome"));
        });

        this.initListeners();

        if (this.state.settings.lineNumbers && !this.state.settings.relNumbers) document.documentElement.classList.add("lineNumbers");
        else document.documentElement.classList.remove("lineNumbers");
        if (this.state.settings.lineNumbers && this.state.settings.relNumbers) document.documentElement.classList.add("relNumbers");
        else document.documentElement.classList.remove("relNumbers");

        this.initTooltipHandler();
    }

    initListeners() {
        document.addEventListener("click", e => {
            if (e.target.matches(".textarea p .link")) {
                window.open(getUrl(e.target.textContent.trim()).href, "_blank");
                return;
            }

            if (e.target.matches(".textarea p .REF")) {
                let line = this.state.editor.doc.Lines.find(line => line.label == e.target.source);
                if (line == undefined) return;
                let column = 0;
                if (line.labelType == "fig") column = Math.min(line.text.length, line.text.trim("").split(" ")[0].length + 1);
                this.state.editor.input.caret.updateCarets([line.from + column]);
                return
            }

            if (e.target.matches(".imgWrapper .editButton")) {
                let wrapper = e.target.parentElement;

                if (wrapper.classList.contains("editing")) { // finishing edit
                    wrapper.attachmentEditor?.finishEditing();
                } else { // starting edit
                    if (wrapper.attachmentEditor == undefined) new AttachmentEditor({
                        url: wrapper.getAttribute("url"),
                        wrapper
                    });
                    wrapper.attachmentEditor.startEditing();
                }
            }

            if (e.target.matches("#attachments .grid .wrapper")) {
                let img = e.target.querySelector("img, iframe");
                if (img.classList.contains("active")) {
                    this.state.registers[""].copy(undefined, undefined, {
                        text: "view" + img.src.split("view")[1] + "\n",
                        decos: [["link"]],
                    });
                    this.state.clipboard.copy(undefined, undefined, {
                        text: "view" + img.src.split("view")[1],
                        decos: [["link"]],
                    });
                    // navigator.clipboard.writeText("view" + img.src.split("view")[1]);
                    this.alert("Copied", "The link to the attachment is on your clipboard");
                    this.closeModal(); // TODO: doesn't transition
                } else {
                    this.attachments.querySelectorAll(".grid .wrapper img.active, .grid .wrapper iframe.active")
                        .forEach(f => f.classList.remove("active"));
                    img.classList.add("active");
                }

                return;
            }

            if (this.state.editor == undefined) return;
            if (!this.state.editor.interactive) return;
            if (this.focus?.isEditor && !this.focus?.classList?.has("prompt")) document.getElementById("focus").focus();
        });

        document.addEventListener("contextmenu", e => {
            if (e.target.matches(".textarea img, .textarea iframe, .textarea .DM, .textarea .reference")) {
                e.preventDefault();
                let el = e.target;
                // while (!el.matches("img, iframe, .DM")) el = el.parentElement;
                let line = el.Line, label = line.label;
                this.state.registers[""].copy(undefined, undefined, {
                    text: label,
                    marks: [[{ from: 0, to: label.length, role: "ref" }]],
                });
                this.state.clipboard.copy(undefined, undefined, {
                    text: label,
                    marks: [[{ from: 0, to: label.length, role: "ref" }]],
                });

                this.alert("Copied", "The reference to the line is now on your clipboard");
            }
        });

        window.addEventListener("resize", _ => {
            this.state.editor.input.caret?.placeAllAt();
        });

        window.addEventListener("blur", () => {
            document.body.classList.add("dim");
        });

        window.addEventListener("focus", () => {
            document.body.classList.remove("dim");
        });

        window.addEventListener("keydown", (e) => {
            if (e.key === "Enter" && this.focus?.classList?.contains("prompt") && Date.now() - this.focus.timestamp > 100) { // if prompt has been open for at least 0.1 second
                let inputs = this.focus.querySelectorAll("input");
                for (let i of inputs) if (i.value == "") return;
                this.focus.querySelector(".submit").click();
            }

            if (key.metaKey(e) && ["o", "p", "e"].includes(e.key)) {
                if (e.key === "o") {
                    e.preventDefault();
                    this.fuzzyFinders.filePicker.open();
                    return;
                }
                if (e.key === "p") {
                    e.preventDefault();
                    this.fuzzyFinders.commandPalette.open();
                    return;
                }
                if (e.key === "e") {
                    e.preventDefault();
                    this.fuzzyFinders.fileExplorer.open();
                    return;
                }
            }
        });

        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "hidden") {
                saveState();
            }
        });

        this.touchStart = undefined;
        document.addEventListener("touchstart", (e) => {
            if (this.touchStart == undefined && e.touches.length === 1) {
                this.touchStart = [e.touches[0].clientX, e.touches[0].clientY];
            } else {
                this.touchStart = undefined;
            }
        });

        document.addEventListener("touchmove", (e) => {
            if (this.touchStart != undefined && e.touches.length === 1) {
                let [x0, y0] = this.touchStart;
                let [x1, y1] = [e.touches[0].clientX, e.touches[0].clientY];
                if (x1 - x0 > 80 && Math.abs(y1 - y0) < 40) {
                    this.touchStart = undefined;
                    this.fuzzyFinders.fileExplorer.open();
                }
                else if (x1 - x0 < -80 && Math.abs(y1 - y0) < 40) {
                    this.touchStart = undefined;
                    this.fuzzyFinders.commandPalette.open();
                }
            }
        })

        document.addEventListener("touchend", () => {
            this.touchStart = undefined;
        });
    }

    async openModal(modal) {
        if (this.focus?.isConnected && this.focus?.matches(".modal")) await this.closeModal();

        modal.classList.add("active");
        modal.animate([
            { opacity: 0, transform: "translate(-50%, 3px)" },
            { opacity: 1, transform: "translate(-50%, 0px)" }
        ], { duration: 100 });
        this.modalBg.style.display = "unset";
        this.modalBg.animate([
            { opacity: 0 },
            { opacity: 1 }
        ], { duration: 100 });

        this.focus = modal;
        let input = modal.querySelector("input");
        if (input) input.focus();
    }

    async closeModal(modal = this.focus) {
        if (modal.classList.contains("modal")) {
            modal.classList.remove("active");
        } else if (modal.classList.contains("prompt")) {
            modal.style.display = "none";
            setTimeout(() => {
                modal.remove();
            }, 100)
        }
        modal.animate([
            { opacity: 1, transform: "translate(-50%, 0px)", display: "flex" },
            { opacity: 0, transform: "translate(-50%, 3px)", display: "flex" }
        ], { duration: 100 });
        this.modalBg.style.display = "none";
        this.modalBg.animate([
            { opacity: 1, display: "unset" },
            { opacity: 0, display: "unset" }
        ], { duration: 100 });

        document.getElementById("focus").focus();
        this.focus = this.state.editor;

        return new Promise(res => {
            setTimeout(() => {
                requestAnimationFrame(() => {
                    if (modal.onClose) modal.onClose();
                    res();
                });
            }, 100)
        });
    }

    focusEditor() {
        this.focus = this.state.editor;
    }

    alert(title, text) {
        let element = document.createElement("div");
        element.classList.add("alert");
        let head = document.createElement("div");
        head.innerText = title;
        head.classList.add("title");
        element.innerText = text;
        element.prepend(head);

        this.alerts.prepend(element);
        element.animate([
            { opacity: "0", transform: "translateX(10px)" },
            { opacity: "1", transform: "translateX(0px)" },
        ], 200);

        setTimeout(() => {
            element.animate([
                { opacity: "1", transform: "translateY(0px)" },
                { opacity: "0", transform: "translateY(10px)" },
            ], 200);
            setTimeout(() => {
                element.remove();
            }, 200)
        }, 3000)
    }

    prompt(title, description, fields) {
        let element = document.createElement("div");
        element.timestamp = Date.now();
        element.classList.add("prompt");
        let innerHTML = `<div class="title">${title}</div><div class="description">${description}</div><div class="grid">`;
        console.log(fields);
        for (let field of fields) switch (field.element || "input") {
            case "input":
                innerHTML += `<label for="${field.name}">${field.name}</label>
                    <input type="${field.type || "text"}" id="${field.name}" name="${field.name}" placeholder="${field.placeholder || ""}" value="${field.value || ""}">`;
                break;
            case "select":
                innerHTML += `<label for="${field.name}">${field.name}</label>
                <select>
                    ${field.options.map(e => `<option value=${e} ${(field.value && field.value == e) ? "selected" : ""}>${e}</option>`).join("\n")}
                </select>`
                break;
        }
        innerHTML += "</div>";
        element.innerHTML = innerHTML;
        let submit = document.createElement("div");
        submit.classList.add("submit");
        submit.innerHTML = "OK";
        element.appendChild(submit);
        this.prompts.appendChild(element);
        element.animate([
            { opacity: "0", transform: "translate(-50%, 3px)" },
            { opacity: "1", transform: "translate(-50%, 0px)" },
        ], 200);
        this.modalBg.style.display = "unset";
        this.modalBg.animate([
            { opacity: 0 },
            { opacity: 1 }
        ], { duration: 100 });

        element.querySelector("input").focus();
        this.focus = element;

        let canBeSubmitted = false;
        setTimeout(() => { canBeSubmitted = true }, 500);

        let promise = new Promise((res) => {
            element.onClose = () => { res(-1) };
            submit.addEventListener("click", _ => {
                if (!canBeSubmitted) return;

                let inputElements = element.querySelectorAll("input, select");
                let inputs = [];
                for (let e of inputElements) inputs.push(e.value);
                element.animate([
                    { opacity: "1", transform: "translate(-50%, 0px)" },
                    { opacity: "0", transform: "translate(-50%, 10px)" },
                ], 200);
                setTimeout(() => {
                    element.remove();
                }, 200)
                this.modalBg.style.display = "none";
                this.modalBg.animate([
                    { opacity: 1, display: "unset" },
                    { opacity: 0, display: "unset" }
                ], { duration: 100 });

                document.getElementById("focus").focus();
                requestAnimationFrame(() => { window.state.UI.focus = window.state.editor; });
                res(inputs);
            });
        });

        return promise;
    }

    initTooltipHandler() { // TODO: not perfect, sometimes doesn't show
        this.tooltipCandidate = { counter: 0 };

        document.addEventListener("mouseover", e => {
            if (!e.target.matches("[tooltip]")) return;

            let currentCounter = this.tooltipCandidate.counter + 1;
            this.tooltipCandidate = { element: e.target, counter: currentCounter };

            setTimeout(() => {
                if (this.tooltipCandidate.counter == currentCounter) {
                    console.log(this.tooltipCandidate.element.getAttribute("tooltip"));
                    this.tooltip.innerHTML = this.tooltipCandidate.element.getAttribute("tooltip");

                    this.tooltip.style.display = "block";
                    this.tooltip.animate([
                        { opacity: "0", transform: "translateY(10px)" },
                        { opacity: "1", transform: "translateY(0px)" },
                    ], 200);
                }
            }, 500);
        });

        document.addEventListener("mouseout", e => {
            if (!e.target.matches("[tooltip]")) return;

            this.tooltipCandidate.counter++;

            if (this.tooltip.style.display != "none") {
                this.tooltip.style.display = "none";
                this.tooltip.animate([
                    { display: "block", opacity: "1", transform: "translateY(0px)" },
                    { display: "block", opacity: "0", transform: "translateY(10px)" },
                ], 200);
            }
        });
    }
}

export default UI;
