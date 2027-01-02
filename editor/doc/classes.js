import newChange from "./changes.js";
import { generateUniqueLabel, nodeSizes, snapshotCarets } from "../assets.js";
import { measureHeight } from "../assets.js";
import newHistory from "./history.js";

const previousSibling = (obj) => {
    if (obj.deleted) return null;
    let depth = 0, node = obj;
    while (node.parent && node.parent.children[0] === node) {
        node = node.parent;
        depth++;
    }
    if (!node.parent) {
        return; // reached doc => last node in its layer
    }
    node = node.parent.children[node.parent.children.indexOf(node) - 1];
    while (depth) {
        node = node.children.at(-1);
        depth--;
    }

    if (node == undefined) return null;
    return node;
}

const nextSibling = (obj) => {
    if (obj.deleted) return null;
    let depth = 0, node = obj;
    while (node.parent && node.parent.children.at(-1) === node) {
        node = node.parent;
        depth++;
    }
    if (!node.parent) return; // reached doc => last node in its layer
    node = node.parent.children[node.parent.children.indexOf(node) + 1];
    while (depth) {
        node = node.children[0];
        depth--;
    }

    if (node == undefined) return null;
    return node;
}

const defineSmartProperties = (Class, properties) => {
    for (let name in properties) {
        Object.defineProperty(Class.prototype, name, {
            get: function() {
                if (this["_update" + name] !== this._updates) {
                    this["_last" + name] = properties[name](this);
                    this["_update" + name] = this._updates;
                }

                return this["_last" + name];
            }
        });
    }
}

const defineVisualSmartProperties = (Class, properties) => {
    for (let name in properties) {
        Object.defineProperty(Class.prototype, name, {
            get: function() {
                if (this["_update" + name] !== this._visual_updates) {
                    this["_last" + name] = properties[name](this);
                    this["_update" + name] = this._visual_updates;
                }

                return this["_last" + name];
            }
        });
    }
}

class Node {
    constructor({ editor, parent, children = [] } = {}) { // changed, chars, text, lines, parent, children
        this.isNode = true;
        this._updates = 1;
        this._visual_updates = 1;

        this.editor = editor;
        if (parent) this.parent = parent;
        this.children = children;
        for (let child of this.children) child.assignParent(this);

        this.size = nodeSizes.node;
    }

    update() {
        this._updates++;
        this._visual_updates++;
        this.parent?.update();
    }

    visualUpdate() {
        this._visual_updates++;
        this.parent?.visualUpdate();
    }

    delete() {
        this.deleted = true;
        this.children = [];
        this.parent.children.splice(this.parent.children.indexOf(this), 1);
        this.update();
    }

    assignParent(parent) {
        this.parent = parent;
    }

    addChild(child, index = -1) {
        if (index === -1) this.children.push(child);
        else this.children = [...this.children.slice(0, index), child, ...this.children.slice(index)];
        child.assignParent(this);
    }

    prependChild(child) {
        this.children.unsift(child);
        child.assignParent(this);
    }

    get Lines() {
        let nodes = [this];
        while (!nodes[0].isLine) nodes = nodes.map(node => node.children).flat();

        return nodes;
    }

    get isTooSmall() {
        return this.children.length < this.size.min;
    }

    get isTooLarge() {
        return this.children.length > this.size.max;
    }

    get previousSibling() {
        return previousSibling(this);
    }

    get nextSibling() {
        return nextSibling(this);
    }
}

defineSmartProperties(Node, {
    chars: function(obj) {
        let chars = 0
        for (let child of obj.children) chars += child.chars;
        return chars;
    },

    lines: function(obj) {
        if (obj.children[0]?.isLine) return obj.children.length;

        let lines = 0;
        for (let child of obj.children) lines += child.lines;
        return lines;
    },

    words: function(obj) {
        let words = 0;
        for (let child of obj.children) words += child.words;
        return words;
    },

    figures: function(obj) {
        let figs = 0;
        for (let child of obj.children) figs += child.figures;
        return figs;
    },

    equations: function(obj) {
        let eqs = 0;
        for (let child of obj.children) eqs += child.equations;
        return eqs;
    },

    references: function(obj) {
        let refs = 0;
        for (let child of obj.children) refs += child.references;
        return refs;
    },

    text: function(obj) {
        return obj.children.map(e => e.text).join("\n");
    },
});
defineVisualSmartProperties(Node, {
    height: function(obj) {
        let height = 0;
        for (let child of obj.children) height += child.height;
        if (height !== obj._lastheight && obj.heightChangeCallback) obj.heightChangeCallback();
        return height;
    },
});

export { Node }

class Leaf extends Node {
    constructor(...args) {
        super(...args);
        this.isLeaf = true;

        this.size = nodeSizes.leaf;
    }
}
export { Leaf }

class Doc extends Node {
    constructor(...args) {
        super(...args)
        this.isDoc = true;
        this.history = newHistory(this.editor);

        this.change = newChange({ editor: this.editor });
        this.size = { min: 0, max: Infinity };
        this.trackedPositions = 0;
    }

    heightChangeCallback() {
        let now = new Date().getTime();
        if (this.heightChangeCallbackTimer && now - this.heightChangeCallbackTimer < 100) return;

        this.heightChangeCallbackTimer = now;
        queueMicrotask(() => {
            this.editor.elements.textarea.style.height = (this.height - this.editor.elements.spacer.getAttribute("height")) + "px";
            // console.log("updating window height"); // TODO: small jumps may occur when window height is updated
        });
    }

    parseMarks() {
        for (let i = 0; i < this.lines; i++) this.line(i).parseMarks();
    }

    line(lineNum) {
        lineNum = Math.max(0, lineNum);
        lineNum = Math.min(this.lines - 1, lineNum);

        let sum = 0, currentNode = this;
        while (!currentNode.children[0].isLine) {
            for (let child of currentNode.children) {
                if (sum + child.lines <= lineNum) {
                    sum += child.lines;
                } else {
                    currentNode = child;
                    break;
                }
            }
        }

        return currentNode.children[lineNum - sum];
    }

    lineAt(index) {
        index = Math.max(0, index);
        if (index >= this.chars) {
            let currentNode = this;
            while (!currentNode.isLine) currentNode = currentNode.children.at(-1);
            return currentNode;
        }

        let sum = 0, currentNode = this;
        while (!currentNode.isLine) {
            for (let child of currentNode.children) {
                if (sum + child.chars <= index) {
                    sum += child.chars
                } else {
                    currentNode = child;
                    break;
                }
            }
        }

        return currentNode;
    }

    lineAtHeight(height) {
        height = Math.max(0, height);
        if (height >= this.height) {
            let currentNode = this;
            while (!currentNode.isLine) currentNode = currentNode.children.at(-1);
            return currentNode;
        }

        let sum = 0, currentNode = this;
        while (!currentNode.isLine) {
            for (let child of currentNode.children) {
                if (sum + child.height <= height) {
                    sum += child.height
                } else {
                    currentNode = child;
                    break;
                }
            }
        }

        return currentNode;
    }

    linesBetween(line1, line2) { // ends excluded
        if (line1 > line2) [line1, line2] = [line2, line1];
        let lines = [];
        for (let i = line1 + 1; i < line2; i++) lines.push(this.line(i));
        return lines;
    }

    charAt(index) {
        let line = this.lineAt(index);
        return line.text.slice(index - line.from, index - line.from + 1) || " ";
    }

    textBetween(from, to) {
        if (from >= to) return "";

        let line1 = this.lineAt(from), line2 = this.lineAt(to);
        if (line1 === line2) return line1.text.slice(from - line1.from, to - line1.from);

        let text = line1.text.slice(from - line1.from);
        for (let i = line1.number + 1; i < line2.number; i++) text += "\n" + this.line(i).text;
        text += "\n" + line2.text.slice(0, to - line2.from);
        // if (to > line2.to) text += "\n" // last line of doc

        return text;
    }

    toggleMark(role) {
        for (let sc of this.editor.input.caret.carets) {
            let from = sc.from, to = sc.to, handled = false,
                line = sc.position.Line, marks = line.marks;

            if (sc.fixedEnd && sc.fixedEnd.Line !== sc.position.Line) continue; // ignore multiline selections
            if (sc.fixedEnd) { // mark selection
                for (let mark of marks) if (mark.start.index < to && mark.end.index > from) mark.delete();
                sc.position.Line.addNewMark({ from, to, role });
                handled = true;
                sc.position.Line.checkMarks();
                continue;
            }

            // no selection
            for (let mark of marks) {
                if (mark.to.index === from) { // toggle end's stickLeftOnInsert
                    mark.to.stickLeftOnInsert = !mark.to.stickLeftOnInsert;
                    line.unrenderedChanges.add("marks");
                    if (mark.to.index == mark.from.index && (mark.to.stickLeftOnInsert || !mark.from.stickLeftOnInsert))
                        // if (mark.to.index - (mark.to.stickLeftOnInsert ? 1 : 0) <= mark.from.index - (mark.from.stickLeftOnInsert ? 1 : 0)) 
                        line.deleteMark(mark);
                    handled = true;
                    break;
                }
                if (mark.from.index === from) { // toggle start's stickLeftOnInsert
                    mark.from.stickLeftOnInsert = !mark.from.stickLeftOnInsert;
                    line.unrenderedChanges.add("marks");
                    if (mark.to.index == mark.from.index && (mark.to.stickLeftOnInsert || !mark.from.stickLeftOnInsert))
                        // if (mark.to.index - (mark.to.stickLeftOnInsert ? 1 : 0) <= mark.from.index - (mark.from.stickLeftOnInsert ? 1 : 0)) 
                        line.deleteMark(mark);
                    handled = true;
                    break;
                }
                if (mark.from.index < from && mark.to.index > from) { // delete mark if selection is inside
                    line.deleteMark(mark);
                    handled = true;
                    break;
                }
            }

            if (!handled) line.addNewMark({ from: sc.from, to: sc.to, role }); // if did nothing, add collapsed mark
        }
        this.editor.input.caret.placeAllAt();
    }
}

export { Doc }

class Line {
    constructor({ editor, parent, text = "", tabs = { full: 0 }, decos = [], marks = [], label } = {}) {
        this.isLine = true;
        this.editor = editor;
        this.text = text;
        this.parent = parent;
        this.tabs = { full: tabs?.full || 0 };
        this.decos = new Set(decos);
        this.marks = marks; // for now, while doc is not ready
        this.lines = 1;
        this.isLabelled = label != undefined;
        this._label = label;

        this.unrenderedChanges = new Set(["text", "tabs", "deco", "marks"]);
        this.positions = [];

        this._updates = 1;
        this._visual_updates = 1;
    }

    assignParent(parent) {
        this.parent = parent;
    }

    parseMarks() {
        this.marks = this.marks.map(e => new Mark(this.editor, e)); // needs to be Array instead of Set so it can be filtered
    }

    update(text = "") {
        this.unrenderedChanges.add("text");
        this.text = text;
        this._updates++;
        this._visual_updates++;
        this.parent.update();
    }

    visualUpdate() {
        this._visual_updates++;
        this.parent.visualUpdate();
    }

    delete() {
        this.deleted = true;
        for (let mark of this.marks) this.deleteMark(mark);
        this.parent.children.splice(this.parent.children.indexOf(this), 1);
        this.update();
    }

    addPosition(position) {
        if (this.positions.length === 0 || this.positions.at(-1).index <= position.index) {
            this.positions.push(position);
            return;
        }

        for (let i in this.positions) {
            if (this.positions[i].index > position.index) {
                this.positions = [...this.positions.slice(0, i), position, ...this.positions.slice(i)];
                break;
            }
        }
    }

    removePosition(position) {
        let index = this.positions.indexOf(position);
        if (index !== -1) this.positions = [...this.positions.slice(0, index), ...this.positions.slice(index + 1)];
    }

    get number() {
        if (this.deleted || !this.parent) return;

        let line = this.parent.children.indexOf(this);

        let currentNode = this.parent;
        while (currentNode.parent) {
            for (let sibling of currentNode.parent.children) {
                if (sibling == currentNode) break;
                line += sibling.lines;
            }

            currentNode = currentNode.parent;
        }

        return line;
    }

    get figures() {
        return 0 + this.decos.has("link");
    }

    get equations() {
        return 0 + this.decos.has("math");
    }

    get references() {
        return 0 + this.decos.has("reference");
    }

    get referencesBefore() {
        return Math.floor(10 * Math.random());
    }

    get sameTypeLabelsBefore() {
        if (this.deleted || !this.parent) return;

        let counter = 0, type = { fig: "figures", eq: "equations", ref: "references" }[this.labelType];

        let currentNode = this;
        while (currentNode.parent) {
            for (let sibling of currentNode.parent.children) {
                if (sibling == currentNode) break;
                counter += sibling[type];
            }

            currentNode = currentNode.parent;
        }

        return counter;
    }

    assignElement(element) {
        this.element = element;
    }

    snapshotDecos() {
        return { line: this.number, decos: Array.from(this.decos), carets: snapshotCarets(this.editor) };
    }

    addDeco(deco, { addToHistory = true } = {}) {
        let startState = this.snapshotDecos();
        let decos = Array.isArray(deco) ? deco : [deco];
        for (let deco of decos) {
            this.unrenderedChanges.add("deco");
            this.decos.add(deco)
        }
        if (addToHistory) this.editor.doc.history.addChange({ from: startState, to: this.snapshotDecos() });
        this.visualUpdate();
    }

    removeDeco(deco, { addToHistory = true } = {}) {
        let startState = this.snapshotDecos();
        let decos = Array.isArray(deco) ? deco : [deco];
        for (let deco of decos) {
            this.unrenderedChanges.add("deco");
            this.decos.delete(deco);
        }
        if (addToHistory) this.editor.doc.history.addChange({ from: startState, to: this.snapshotDecos() });
        this.visualUpdate();
    }

    toggleDeco(deco, { addToHistory = true } = {}) {
        let startState = this.snapshotDecos();
        let decos = Array.isArray(deco) ? deco : [deco];
        for (let deco of decos) {
            this.unrenderedChanges.add("deco");
            this.decos.has(deco) ? this.decos.delete(deco) : this.decos.add(deco);
        }
        if (addToHistory) this.editor.doc.history.addChange({ from: startState, to: this.snapshotDecos() });
        this.visualUpdate();
    }

    setDecos(decos, { addToHistory = true } = {}) {
        let startState = this.snapshotDecos();
        this.unrenderedChanges.add("deco");
        for (let deco of this.decos) if (!decos.includes(deco)) this.decos.delete(deco);
        for (let deco of decos) this.decos.add(deco);
        if (addToHistory) this.editor.doc.history.addChange({ from: startState, to: this.snapshotDecos() });
        this.visualUpdate();
    }

    setTabs(type, number) {
        this.unrenderedChanges.add("tabs");
        this.tabs[type] = Math.max(number, 0);
        this.visualUpdate();
    }

    exportMarks() {
        return this.marks.map(e => ({ from: e.from.index, to: e.to.index, role: e.role, stickLeft: [e.from.stickLeftOnInsert, e.to.stickLeftOnInsert] }));
    }

    snapshotMarks() {
        return { line: this.number, marks: this.exportMarks(), carets: snapshotCarets(this.editor) };
    }

    addMark(Mark, { addToHistory = true } = {}) {
        if (this.marks.includes(Mark)) return;
        let startState = this.snapshotMarks();
        this.marks.push(Mark);
        this.unrenderedChanges.add("marks");
        if (addToHistory) this.editor.doc.history.addChange({ from: startState, to: this.snapshotMarks() });
    }

    addNewMark(mark, { addToHistory = true } = {}) {
        let startState = this.snapshotMarks();
        let marks = Array.isArray(mark) ? mark : [mark];
        for (let mark of marks) this.marks.push(new Mark(this.editor, mark));
        this.unrenderedChanges.add("marks");
        if (addToHistory) this.editor.doc.history.addChange({ from: startState, to: this.snapshotMarks() });
    }

    removeMark(Mark, { addToHistory = true } = {}) {
        let startState = this.snapshotMarks();
        let index = this.marks.indexOf(Mark);
        if (index === -1) return;
        this.removePosition(Mark.from);
        this.removePosition(Mark.to);
        this.marks = [...this.marks.slice(0, index), ...this.marks.slice(index + 1)];
        if (addToHistory) this.editor.doc.history.addChange({ from: startState, to: this.snapshotMarks() });
    }

    deleteMark(mark, { addToHistory = true } = {}) {
        let startState = this.snapshotMarks();
        let marks = Array.isArray(mark) ? mark : [mark];
        for (let mark of marks) {
            if (!this.marks.includes(mark)) continue;

            let index = this.marks.indexOf(mark);
            this.marks = this.marks.slice(0, index).concat(this.marks.slice(index + 1));
            mark.delete();
        }
        this.unrenderedChanges.add("marks");
        if (addToHistory) this.editor.doc.history.addChange({ from: startState, to: this.snapshotMarks() });
    }

    setMarks(marks, { addToHistory = true } = {}) {
        let startState = this.snapshotMarks();
        for (let mark of this.marks) this.removeMark(mark, { addToHistory });
        this.marks = marks.map(e => new Mark(this.editor, e));
        this.unrenderedChanges.add("marks");
        if (addToHistory) this.editor.doc.history.addChange({ from: startState, to: this.snapshotMarks() });
    }

    checkMarks() {
        let marks = this.marks.sort((a, b) => a.from.index - b.from.index);
        for (let i = 1; i < this.marks.length; i++) {
            let prevMark = marks[i - 1], mark = marks[i];
            if (prevMark.to.index < mark.from.index) continue;
            if (prevMark.role === mark.role) { // if same role, merge
                let start = prevMark.from.index;
                prevMark.delete();
                mark.from.reassign(start);
            } else {
                mark.from.stickLeftOnInsert = false;
                // if (prevMark.to.index > mark.from.index) prevMark.to.reassign(mark.from.index); // if overlapped, push right side to the left
            }
        }
    }

    get from() {
        if (this.deleted || !this.parent) return;

        let sum = 0;
        let currentNode = this;
        while (currentNode.parent) {
            for (let sibling of currentNode.parent.children) {
                if (sibling == currentNode) {
                    currentNode = currentNode.parent;
                    break;
                }

                sum += sibling.chars;
            }
        }

        return sum;
    }

    get to() {
        return this.from + this.chars - 1;
    }

    get verticalOffset() {
        if (this.deleted || !this.parent) return;

        let sum = 0;
        let currentNode = this;
        while (currentNode.parent) {
            for (let sibling of currentNode.parent.children) {
                if (sibling == currentNode) {
                    currentNode = currentNode.parent;
                    break;
                }

                sum += sibling.height;
            }
        }

        return sum;
    }

    get Lines() {
        return [this];
    }

    get previousSibling() {
        return previousSibling(this);
    }

    get nextSibling() {
        return nextSibling(this);
    }

    get label() {
        if (!this.isLabelled) {
            this._label = generateUniqueLabel();
            this.isLabelled = true;
            this.unrenderedChanges.add("text");
            this.editor.render.renderLine(this);
            this.editor.input.caret.placeAllAt();
        }
        return this._label;
    }

    get labelType() {
        if (!this.isLabelled) return;
        if (this.decos.has("link")) return "fig";
        if (this.decos.has("math")) return "eq";
        if (this.decos.has("reference")) return "ref";
    }
}

defineSmartProperties(Line, {
    chars: function(obj) {
        return obj.text.length + 1;
    },

    words: function(obj) {
        return obj.text.split(" ").length;
    },
});
defineVisualSmartProperties(Line, {
    height: function(obj) {
        return measureHeight(obj);
    }
})

export { Line }


class Position {
    constructor(pos, doc = window.doc, { stickWhenDeleted = true, stickLeftOnInsert = false, caret, track = true } = {}) {
        this.isPosition = true;
        this.doc = doc;
        this.stickWhenDeleted = stickWhenDeleted;
        this.stickLeftOnInsert = stickLeftOnInsert;
        if (caret) this.caret = caret;
        this.track = track;
        this.assign(pos);

        if (track) this.doc.trackedPositions++;
    }

    assign(pos) {
        if (!Array.isArray(pos)) { // pos is absolute index
            let index = Math.max(0, Math.min(pos, this.doc.chars - 1));

            let sum = 0, currentNode = this.doc, counter = 0;
            while (!currentNode.isLine) {
                if (currentNode.children.length === 0) continue;
                for (let child of currentNode.children) {
                    if (sum + child.chars <= index) {
                        sum += child.chars;
                    } else {
                        currentNode = child;
                        break;
                    }
                }
                counter++;
                if (counter > 10) break;
            }

            this.Line = currentNode;
            this.column = index - sum;
        } else { // pos is [line, column]
            let [line, column] = pos;

            let sum = 0, currentNode = this.doc;
            while (!currentNode.isLine) {
                for (let child of currentNode.children) {
                    if (sum + child.lines <= line) {
                        sum += child.lines;
                    } else {
                        currentNode = child;
                        break;
                    }
                }
            }

            this.Line = currentNode;
            this.column = column;
        }

        if (this.track) this.Line.addPosition(this);
    }

    get index() {
        let index = this.column;
        let node = this.Line;

        while (node.parent) {
            for (let sibling of node.parent.children) {
                if (sibling == node) break;
                index += sibling.chars;
            }

            node = node.parent;
        }

        return index;
    }

    get line() {
        return this.Line.number;
    }

    reassign(pos) {
        let lastIndex = this.index
        if (pos === this.index) return this;
        if (this.Line) this.Line.removePosition(this);
        this.assign(pos);

        if (this.range && this.range.role === "selection") this.range.reassignCallback(this, lastIndex);

        return this;
    }

    delete() {
        this.Line.removePosition(this);
        this.deleted = true;
        if (this.range && !this.range.deleted) {
            this.range.delete();
            this.range = undefined;
        }

        if (this.track) this.doc.trackedPositions--;
    }

    addToRange(range, pair) {
        this.range = range;
        this.pair = pair;
    }
}

export { Position }

class Range {
    constructor(editor, from, to, { role = "selection" } = {}) {
        this.isRange = true;
        // console.log("range created from", from, "to", to);
        this.editor = editor;
        this.doc = editor.doc;
        if (from > to) [from, to] = [to, from];
        this.from = from;
        this.to = to;
        this.role = role;
        from.addToRange(this, to);
        to.addToRange(this, from);
        this.reassignCallback();
    }

    reassignCallback(pos, lastIndex) {
        if (this.role !== "selection") return;
        let lines = pos === undefined
            ? [this.start.Line.number, this.end.Line.number]
            : [pos.Line.number, this.editor.doc.lineAt(lastIndex).number];
        requestAnimationFrame(async () => {
            await Promise.all(window.renderPromises || []);
            for (let i = Math.min(...lines); i <= Math.max(...lines); i++) this.editor.render.selection.renderRanges(this.editor.doc.line(i));
        });
    }

    get collapsed() {
        return this.from?.index !== this.to?.index;
    }

    get start() {
        return this.from?.index <= this.to?.index ? this.from : this.to;
    }

    get end() {
        let bigger = this.from?.index <= this.to?.index ? this.to : this.from;
        let addOne = this.role === "selection" && this.editor.input.caret.style !== "bar";
        if (addOne) {
            return new Position(bigger.index + 1, this.editor.doc, { track: false });
        } else return bigger;
    }

    get text() {
        return this.editor.doc.textBetween(this.start, this.end);
    }

    delete() {
        if (this.Range) this.editor.render.selection.removeRange(this);
        this.from = undefined;
        this.to = undefined;
        this.deleted = true;
    }
}

export { Range }

class Mark extends Range {
    constructor(editor, { from, to, role = "math", stickLeft } = {}) {
        super(
            editor,
            new Position(from, editor.doc, { stickLeftOnInsert: (stickLeft != undefined) ? stickLeft[0] : true }),
            new Position(to, editor.doc, { stickLeftOnInsert: (stickLeft != undefined) ? stickLeft[1] : false }),
            { role },
        )
        this.isMark = true;
    }

    delete({ addToHistory = true } = {}) {
        this.from.Line.removeMark(this, { addToHistory });
        this.deleted = true;
        this.from.delete();
        this.to.delete();
        this.from = undefined;
        this.to = undefined;
    }

    reassign(from, to, { changedTo } = {}) {
        let addToHistory = false;
        if (this.deleted) return;
        // console.log("reassigning mark", this, this.from.index, this.to.index, from, to, { addToHistory });
        if (from === this.from.index && to === this.to.index || from == undefined && to == undefined) return;
        let initialFrom = this.from.index, initialTo = this.to.index, initialLine = this.from.Line;
        let inserted = to > this.to.index,
            sliding = (from !== undefined && from !== this.from.index),
            shrinking = ((to == undefined ? this.to.index : to) - (from == undefined ? this.from.index : from)) < (this.to.index - this.from.index);
        // sliding and shrinking can be true at the same time!

        // <Inserted>
        if (inserted && sliding) {
            // console.log("sliding right");
            // let startState = { line: this.from.Line.number, marks: this.from.Line.marks.map(e => ({ role: e.role, from: e.from.index, to: e.to.index })) };
            this.from.reassign(from);
            this.to.reassign(to);
            if (this.from.Line !== initialLine) {
                // console.log("updating mark's line", initialLine, this.from.Line);
                initialLine.removeMark(this, { addToHistory });
                this.from.Line.addMark(this, { addToHistory });
            } else {
                // let endState ={ line: this.from.Line.number, marks: this.from.Line.marks.map(e => ({ role: e.role, from: e.from.index, to: e.to.index })) }; 
                // if (addToHistory) this.editor.doc.history.addChange({from: startState, to: endState});
            }

            return;
        }

        if (inserted && !sliding) {
            // console.log("expanding");
            this.to.reassign(Math.min(this.to.Line.to, to));
            return;
        }
        // </Inserted>

        // <Deleted>
        if (sliding) {
            // console.log("sliding left");
            // let startState = { line: this.from.Line.number, marks: this.from.Line.marks.map(e => ({ role: e.role, from: e.from.index, to: e.to.index })) };
            this.from.reassign(from);
            this.to.reassign(to);
            if (this.from.Line !== initialLine) {
                // console.log("updating mark's line", initialLine, this.from.Line);
                initialLine.removeMark(this, { addToHistory });
                this.from.Line.addMark(this, { addToHistory });
            } else {
                // let endState ={ line: this.from.Line.number, marks: this.from.Line.marks.map(e => ({ role: e.role, from: e.from.index, to: e.to.index })) }; 
                // if (addToHistory) this.editor.doc.history.addChange({from: startState, to: endState});
            }

            let closestMark = this.from.Line.marks.filter(e => e !== this && e.to.index <= this.from.index).sort((a, b) => b.from.index - a.from.index)[0];
            if (closestMark != undefined && closestMark.to.index == this.from.index) {
                if (closestMark.role === this.role) { // merge
                    // console.log("merging marks");
                    let start = closestMark.from.index;
                    closestMark.delete();
                    this.from.reassign(start);
                } else { // make sure writing into both marks at the same time is impossible
                    // console.log("keeping distance");
                    this.from.stickLeftOnInsert = false;
                }
            }
        }

        if (shrinking) {
            // console.log("shrinking");
            this.to.reassign(to);
            if (this.from.index == this.to.index
                && (!this.from.stickLeftOnInsert || this.to.stickLeftOnInsert || sliding || changedTo > initialTo)) {
                // console.log("deleting mark");
                this.delete({ addToHistory });
            }
        }
        // </Deleted>
    }
}
