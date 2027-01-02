import Environment from "../environment.js";

const nodeSizes = {
    leaf: { min: 16, initial: 32, max: 64 },
    node: { min: 16, initial: 32, max: 64 },
};

const treeWalkerIgnore = "mjx-container *, .IM, .IM *, .REF, .editButton";

const generateUniqueLabel = (length = 10) => {
    const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

    let label = "";
    for (let i = 0; i < length; i++) label = label + abc[Math.floor(Math.random() * abc.length)];

    return label;
};

const checkTreeStructure = (doc) => {
    let errorCounter = 0;
    let checkNode = (node) => {
        if (node.isTooSmall) {
            console.error(node, "is too small!!!");
            errorCounter++;
            return;
        } else if (node.isTooLarge) {
            console.error(node, "is too large!!!");
            errorCounter++;
            return;
        }

        for (let child of node.children || []) checkNode(child);
    }
    checkNode(doc);

    if (errorCounter === 0) console.log("%c Nothing to see here, everything is conducting themselves", "color: green; font-weight: bold");
}

const checkSpeed = (N = 100000) => {
    let abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZáéíóöőúüűzabcdefghijklmnopqrstuvwxyzÁÉÍÓÖŐÚÜŰ 1234567890!@#$%^&*()-=_+[]\\{}|;':.".split("").concat(Array(10).fill("\n"));
    console.time();
    for (let i = 0; i < N; i++) {
        window.doc.change.insert(abc[Math.floor(Math.random() * abc.length)], Math.floor(Math.random() * window.doc.chars), { noCallback: true });
    }
    console.log(`Time for ${N} Doc edits:`);
    console.timeEnd();
    console.time();
    // for (let line of window.doc.Lines) {
    //     window.render.renderLine(line);
    // }
    window.doc.change.runCallbacks();
    console.log(`Time for ${window.doc.lines} renders:`);
    console.timeEnd();
}
window.checkSpeed = checkSpeed;

const getColumnAt = (element, x, y, { style = "bar" } = {}) => {
    if (!element.isConnected) return 0;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let index = 0;

    while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentNode.matches(treeWalkerIgnore)) continue;
        const text = node.nodeValue;

        let prevX;
        for (let i = 0; i <= text.length; i++) {
            const range = document.createRange();
            range.setStart(node, i);
            range.setEnd(node, i);

            const rect = range.getBoundingClientRect();
            if (!rect) continue;
            if (i == 0) {
                prevX = rect.right;
                continue;
            }

            // Check if point is within this rect
            if (y >= rect.top - 4 && y <= rect.bottom + 2 && x <= rect.right) { // characters' boxes don't reach the top of the element
                return index + i - ((x - prevX < rect.right - x || style !== "bar") ? 1 : 0);
            }
            // if (y >= rect.top && y <= rect.bottom && x <= rect.right) {
            //     return index + i - ((x - prevX < rect.right - x || style !== "bar") ? 1 : 0);
            // }
            prevX = rect.right;
        }
        index += text.length;
    }

    return Math.max(0, index - 1 - (style !== "bar")); // not between any two characters, returning last possible position
}

const getLineBreaks = (line, nodes) => {
    if (nodes == undefined) {
        if (!line.element?.isConnected) return [];
        const walker = document.createTreeWalker(line.element, NodeFilter.SHOW_TEXT);
        nodes = [];
        while (walker.nextNode()) {
            let textNode = walker.currentNode;
            if (textNode.parentNode.matches(treeWalkerIgnore)) continue;
            nodes.push(textNode);
        }
    }

    const lineBreaks = [];

    const range = document.createRange();

    let prevRect;
    for (let i = 1; i < line.text.length; i++) {
        let nodeAt1 = _nodeAt(nodes, i - 1);
        let nodeAt2 = _nodeAt(nodes, i);
        range.setStart(...nodeAt1);
        range.setEnd(...nodeAt2);
        let Rects = range.getClientRects();
        if (Rects.length === 0) continue;

        // if (Rects.length > 1 && nodeAt1[0] === nodeAt2[0]) { // TODO: what if new node starts right at the beggining of a new line
        //     lineBreaks.push(i - 1);
        // } else if (Rects.length > 1 && Rects[0].left > Rects[1].left && Rects[0].bottom < Rects[1].top) lineBreaks.push(i);
        // else if (prevRect && prevRect.left > Rects[0].left && prevRect.bottom < Rects[0].top) lineBreaks.push(i - 1);

        // Code above relied on a WebKit bug fixed in MacOS 27
        // characters at the end of wrapped lines would have two rects, one with width 0.
        if (prevRect && prevRect.bottom < Rects[0].top) {
            // console.log(i, prevRect, Rects[0], line.text.slice(0, i));
            lineBreaks.push(i - 1);
        }
        // if (Rects.length !== 1) console.error("Not 1 rect", i, Rects, line.text.slice(0, i)); // doesn't cause problems, but unknown behaviour

        prevRect = Rects[Rects.length - 1];
    }

    return lineBreaks; // relative to line.from
}

const _nodeAt = (nodes, index) => {
    let i = 0;
    for (let node of nodes) {
        if (node.textContent.length + i > index) return [node, index - i];
        i += node.textContent.length;
    }

    return [nodes.at(-1), nodes.at(-1).textContent.length];
}

const nodeAt = (pos) => { // takes in only a pos, so always stays before endChar
    let nodes = [], column = pos.column;
    if (!pos.Line.element?.isConnected) return;
    const walker = document.createTreeWalker(pos.Line.element, NodeFilter.SHOW_TEXT);
    nodes = [];
    while (walker.nextNode()) {
        let textNode = walker.currentNode;
        if (textNode.parentNode.matches(treeWalkerIgnore)) continue;
        nodes.push(textNode);
    }

    let i = 0;
    for (let node of nodes) {
        if (node.textContent.length + i > column) return [node, column - i];
        i += node.textContent.length;
    }

    return [nodes.at(-1), nodes.at(-1).textContent.length];
}

const nodeInLineAtColumn = (line, column) => { // takes in a line and a column, so it can return with endChar included
    let nodes = [];
    if (!line.element?.isConnected) return;
    const walker = document.createTreeWalker(line.element, NodeFilter.SHOW_TEXT);
    nodes = [];
    while (walker.nextNode()) {
        let textNode = walker.currentNode;
        if (textNode.parentNode.matches(treeWalkerIgnore)) continue;
        nodes.push(textNode);
    }

    let i = 0;
    for (let node of nodes) {
        if (node.textContent.length + i > column) return [node, column - i];
        i += node.textContent.length;
    }

    return [nodes.at(-1), nodes.at(-1).textContent.length];
}

// Binary serach inside one visual line
const findXInVisualLine = (x, nodes, from, to) => { // TODO: check for edge cases
    let min = from, max = to;
    let range = document.createRange();
    range.setStart(..._nodeAt(nodes, min));
    range.setEnd(..._nodeAt(nodes, max));

    let Rects = range.getClientRects();
    let rects = [];
    for (let rect of Rects) if (rect.width !== 0) rects.push(rect);
    if (rects.length && rects[0].left > x) return min;
    if (rects.length && rects.at(-1).right < x) return max - 1;
    let lastUpdate = false;
    while (max - min > 1 && !lastUpdate) {
        if (max - min <= 1) lastUpdate = true;
        let current = Math.floor((min + max) / 2);
        range.setStart(..._nodeAt(nodes, min));
        range.setEnd(..._nodeAt(nodes, current));
        Rects = range.getClientRects();
        rects = [];
        for (let rect of Rects) if (rect.width !== 0) rects.push(rect);
        if (rects.length && rects[0].left <= x + 1 // +1 for correcting floating point and measurement errors
            && rects.at(-1).right >= x - 1) max = current;
        else min = current;
    }

    return (rects.at(-1)?.right - x > x - rects[0]?.left)
        ? min
        : Math.min(max, to - 1);
}

const findXIndicesInLine = (x, line) => { // works even when height: 0; transform: scaleY(0)
    if (line.chars === 1) return [line.from];

    const indices = [];

    if (!line.element?.isConnected) return [line.from];
    const walker = document.createTreeWalker(line.element, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
        let textNode = walker.currentNode;
        if (textNode.parentNode.matches(treeWalkerIgnore)) continue;
        nodes.push(textNode);
    }

    let linebreaks = getLineBreaks(line, nodes);
    linebreaks.unshift(0);
    linebreaks.push(line.chars);

    for (let i = 0; i < linebreaks.length - 1; i++) {
        let from = linebreaks[i], to = linebreaks[i + 1];
        indices.push(findXInVisualLine(x, nodes, from, to) + line.from);
    }

    return indices;
}

const getVisualLineAt = (position, editor) => {
    let line = position.Line || editor.doc.lineAt(position);
    let index = position.index;
    if (index == undefined) index = position;
    let linebreaks = getLineBreaks(line);
    linebreaks.unshift(0);
    linebreaks.push(line.chars);

    let from, to;
    for (let linebreak of linebreaks) {
        if (line.from + linebreak <= index) from = line.from + linebreak;
        if (to == undefined && line.from + linebreak > index) to = line.from + linebreak - 1;
    }

    return { from, to };
}

const exportFile = (editor = window.editor) => {
    let content = [];
    for (let i = 0; i < editor.doc.lines; i++) {
        let line = editor.doc.line(i);
        let decos = [];
        for (let deco of line.decos) decos.push(deco);
        let marks = line.marks.map(e => ({ role: e.role, from: e.from.index, to: e.to.index }));
        let myLine = {};
        if (line.text.length) myLine.text = line.text;
        if (line.tabs) myLine.tabs = line.tabs;
        if (decos.length) myLine.decos = decos;
        if (marks.length) myLine.marks = marks;
        if (line.isLabelled) myLine.label = line.label;

        content.push(myLine);
    }

    console.log(content);
    return content;
}
window.exportFile = exportFile;

const getDataUri = async (link) => {
    // Use the proxy
    const proxiedUrl = Environment.url + `proxy-image?url=${encodeURIComponent(link)}`;

    // Load image in the DOM
    const img = new Image();
    img.crossOrigin = "anonymous"; // not strictly necessary for same-origin
    img.src = proxiedUrl;

    await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
    });

    // Draw to canvas
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);

    // Get data URI
    return canvas.toDataURL("image/png");
}

const exportToHTML = async (editor = window.editor) => {
    let content = ["<head>"];
    let title = window.state.files.find(e => e.id == editor.fileId)?.name || editor.fileId;
    if (title) content.push(`<title>${title}</title>`);
    let author = window.state.user?.name;
    if (author) content.push(`<meta name="author" content="${author}">`);
    let date = new Intl.DateTimeFormat(undefined, {
        year: "numeric",
        month: "short",
        day: "2-digit"
    }).format(new Date());
    content.push(`<meta name="date" content="${date}">`, `</head>`, `<body>`);

    for (let i = 0; i < editor.doc.lines; i++) {
        let line = editor.doc.line(i), text = line.text;
        let lineElementTags = ["<p>", "</p>"], lineElementClasses = [];

        if (["•", "–", "∘"].includes(text.charAt(0))) {
            text = "- " + text.slice(2);
        }

        let decos = line.decos;
        let markSigns = {
            math: ["<span class=\"math\">", "</span>"],
            italic: ["<i>", "</i>"],
            bold: ["<b>", "</b>"],
            underline: ["<u>", "</u>"],
        }
        let marks = line.marks.sort((a, b) => a.from.index - b.from.index).map(e => [e.start.column, e.end.column, e.role]);
        let offset = 0;
        for (let mark of marks) {
            if (markSigns[mark[2]] == undefined) continue;
            if (mark[0] == mark[1]) continue;
            text = text.slice(0, mark[0] + offset)
                + markSigns[mark[2]][0]
                + text.slice(mark[0] + offset, mark[1] + offset)
                + markSigns[mark[2]][1]
                + text.slice(mark[1] + offset);
            offset += markSigns[mark[2]][0].length + markSigns[mark[2]][1].length;
        }

        // if (decos.has("math") && text.trim() !== "") text = "\\[" + text + "\\]";
        if (decos.has("math")) lineElementClasses.push("math", "display");

        for (let j = 1; j < 6; j++) if (decos.has(`h${j}`)) {
            lineElementTags = [`<h${j}>`, `</h${j}>`];
            break;
        }

        for (let lineDeco of ["underline", "bold", "italic"]) if (decos.has(lineDeco)) lineElementClasses.push(lineDeco);

        // else if (decos.has("link")) {
        //     let url = encodeURIComponent(getUrl(line.text.trim()).href);
        //     text = "![](" + (Environment.url + `proxy-image?url=${url}`) + ")";
        //     insertEmptyLineInFront = true;
        //     text += "\n";
        // }

        for (let j = 0; j < line.tabs.full || 0; j++) text = "\t" + text;

        if (lineElementClasses.length > 0)
            lineElementTags[0] = lineElementTags[0].slice(0, -1) + ` class="${lineElementClasses.join(" ")}">`;
        text = lineElementTags.join(text);

        content.push(text);
    }

    content.push(`</body>`);
    content = content.join("\n");
    content = content.replaceAll("⇒", " \\(\\implies\\) ");
    content = content.replaceAll("→", " \\(\\rightarrow\\) ");
    content = content.replaceAll("⇐", " \\(\\Leftarrow\\) ");
    content = content.replaceAll("←", " \\(\\leftarrow\\) ");
    content = content.replaceAll("⇔", " \\(\\Longleftrightarrow\\) ");
    content = content.replaceAll("↔", " \\(\\longleftrightarrow\\) ");
    content = content.replaceAll("↦", " \\(\\mapsto\\) ");
    content = content.replaceAll("↤", " \\(\\mapsfrom\\) ");

    console.log(content);
    return content;
}
window.exportToHTML = exportToHTML;

const hashURL = (url) => {
    let hash = 5381; // classic starting seed (DJB2)

    for (let i = 0; i < url.length; i++) {
        hash = ((hash << 5) + hash) + url.charCodeAt(i); // hash * 33 + c
        hash = hash >>> 0; // force unsigned 32-bit
    }

    // reduce to 8 digits (0–99,999,999)
    return hash % 100000000;
}

// const exportToLaTeX = async (editor = window.editor) => {
//     let content = ["\n\\documentclass{article}", preamble];
//     let title = window.state.files.find(e => e.id == editor.fileId)?.name || editor.fileId;
//     if (title) content.push(`\\title{${title}}`);
//     let author = window.state.user?.name;
//     if (author) content.push(`\\author{${author}}`);
//     let date = new Intl.DateTimeFormat(undefined, {
//         year: "numeric",
//         month: "short",
//         day: "2-digit"
//     }).format(new Date());
//     content.push(
//         `\\date{${date}}`,
//         `\\begin{document}`,
//         `\\maketitle`
//     );
//
//     for (let i = 0; i < editor.doc.lines; i++) {
//         let line = editor.doc.line(i), text = line.text;
//         if (text.length == 0) continue;
//         let prevLine = i - 1 >= 0 ? editor.doc.line(i - 1) : undefined, nextLine = i + 1 < editor.doc.lines ? editor.doc.line(i + 1) : undefined;
//         let insertLineBefore, insertLineAfter, insertLineBreakAfter = true;
//
//         let offset = 0;
//         if (["•", "–", "∘"].includes(text.charAt(0))) {
//             let firstChar = text.charAt(0);
//             text = "\\item " + text.slice(2);
//             // insertLineBreakAfter = false;
//             offset = 4;
//             if (!prevLine || prevLine.text.charAt(0) != firstChar) insertLineBefore = `\\begin{itemize}[label=${firstChar}]`;
//             if (!nextLine || nextLine.text.charAt(0) != firstChar) insertLineAfter = `\\end{itemize}`;
//         }
//
//         let decos = line.decos;
//         let markSigns = {
//             math: ["\\(", "\\)"],
//             italic: ["\\textit{", "}"],
//             bold: ["\\textbf{", "}"],
//             underline: ["\\underline{", "}"],
//         }
//         let marks = line.marks.sort((a, b) => a.from.index - b.from.index).map(e => [e.start.column, e.end.column, e.role]);
//         for (let mark of marks) {
//             if (markSigns[mark[2]] == undefined) continue;
//             if (mark[0] == mark[1]) continue;
//             text = text.slice(0, mark[0] + offset)
//                 + markSigns[mark[2]][0]
//                 + text.slice(mark[0] + offset, mark[1] + offset)
//                 + markSigns[mark[2]][1]
//                 + text.slice(mark[1] + offset);
//             offset += markSigns[mark[2]][0].length + markSigns[mark[2]][1].length;
//         }
//
//         let decoNames = { "underline": ["\\underline{", "}"], "bold": ["\\textbf{", "}"], "italic": ["\\textit{", "}"] };
//         for (let deco in decoNames) if (line.decos.has(deco)) text = decoNames[deco].join(text);
//
//         if (decos.has("math") && text.trim() !== "") text = "\\[" + text + "\\]";
//         let headingNames = ["section", "subsection", "subsubsection", "paragraph", "subparagraph"];
//
//         for (let j = 1; j < 5; j++) if (line.decos.has(`h${j}`)) {
//             text = `\\${headingNames[j - 1]}{` + text + "}";
//             break;
//         }
//
//         if (decos.has("link")) {
//             let url0 = getUrl(line.text.trim());
//             // let url = encodeURIComponent(url0.href);
//             let url = url0.href;
//             for (let char of "%_&#{}") url = url.replaceAll(char, `\\${char}`);
//             let isSvg = window.location.hostname == url0.hostname;
//             let name = isSvg ? `${url0.attachmentUrl}.svg` : `asset${hashURL(url)}.${url0.pathname.split(".").at(-1)}`;
//             // let name = isSvg ? `${url0.attachmentUrl}.svg` : `asset.${url0.pathname.split(".").at(-1)}`;
//             let download = `\\immediate\\write18{curl -o ${name} ${url}}`;
//             let link = `\\noindent\\hfill
// ${isSvg ? `\\includesvg[width=0.6\\textwidth]{${name}}` : `\\includegraphics[width=0.6\\textwidth]{${name}}`}
// \\hfill\\mbox{}`;
//             // ${isSvg ? `\\includesvg[width=0.6\\textwidth]{${name}}` : `\\includegraphics[width=0.6\\textwidth]{${name}}`}
//             text = download + "\n" + link;
//         }
//
//         for (let j = 0; j < line.tabs.full || 0; j++) text = "\\indent " + text;
//         if (insertLineBefore) text = insertLineBefore + "\n" + text;
//         if (insertLineAfter) text = text + "\n" + insertLineAfter;
//         if (insertLineBreakAfter) text += "\n";
//
//         content.push(text);
//     }
//
//     content.push("\\end{document}");
//
//     content = content.join("\n");
//     content = content.replaceAll("⇒", " $\\implies$ ");
//     content = content.replaceAll("→", " $\\rightarrow$ ");
//     content = content.replaceAll("⇐", " $\\Leftarrow$ ");
//     content = content.replaceAll("←", " $\\leftarrow$ ");
//     content = content.replaceAll("⇔", " $\\Longleftrightarrow$ ");
//     content = content.replaceAll("↔", " $\\longleftrightarrow$ ");
//     content = content.replaceAll("↦", " $\\mapsto$ ");
//     content = content.replaceAll("↤", " $\\mapsfrom$ ");
//
//     console.log(content);
//     navigator.clipboard.writeText(content);
//     return content;
// }
// window.exportToLaTeX = exportToLaTeX;

const exportToMD = async (editor = window.editor, {
    title = window.state.files.find(e => e.id == editor.fileId)?.name.split("/").at(-1) || editor.fileId,
    author = window.state.user?.name,
    date = new Intl.DateTimeFormat(undefined, {
        year: "numeric",
        month: "short",
        day: "2-digit"
    }).format(new Date()),
    from = 0,
    to = editor.doc.lines
} = {}) => {
    let content = ["---"];
    // let title = window.state.files.find(e => e.id == editor.fileId)?.name.split("/").at(-1) || editor.fileId;
    if (title) content.push(`title: ${title}`);
    // let author = window.state.user?.name;
    if (author) content.push(`author: ${author}`);
    // let date = new Intl.DateTimeFormat(undefined, {
    //     year: "numeric",
    //     month: "short",
    //     day: "2-digit"
    // }).format(new Date());
    content.push(`date: ${date}
---`);

    let referenced = new Set();
    for (let i = from; i < to; i++) {
        let line = editor.doc.line(i), text = line.text;
        line.marks.filter(e => e.role == "ref").forEach(e => referenced.add(text.slice(e.start.column, e.end.column)));
    }

    for (let i = from; i < to; i++) {
        let line = editor.doc.line(i), text = line.text;
        if (text.trim() == "") {
            content.push("");
            continue;
        }
        let insertEmptyLineInFront = false;

        if (["•", "–", "∘"].includes(text.charAt(0))) {
            text = "- " + text.slice(2);
            if (i > 0 && !["•", "–", "∘"].includes(editor.doc.line(i - 1).text.charAt(0)))
                insertEmptyLineInFront = true;
        }

        let decos = line.decos;
        let markSigns = {
            math: ["$", "$"],
            italic: ["*", "*"],
            bold: ["**", "**"],
            underline: ["<u>", "</u>"],
            ref: ["@", ""],
        }
        let marks = line.marks.sort((a, b) => a.from.index - b.from.index).map(e => [e.start.column, e.end.column, e.role]);
        if (decos.has("math")) marks = [];
        let offset = 0;
        for (let mark of marks) {
            let signs = markSigns[mark[2]];
            if (signs == undefined) continue;
            if (mark[0] == mark[1]) continue;
            let [signLeft, signRight] = signs;
            if (mark[2] == "ref") {
                let referencedLine = editor.doc.Lines.find(e => e.label == text.slice(mark[0] + offset, mark[1] + offset))
                if (referencedLine == undefined) continue;
                if (["fig", "eq"].includes(referencedLine.labelType)) {
                    signLeft = `@${referencedLine.labelType}:`;
                } else {
                    signLeft = `[[${referencedLine.sameTypeLabelsBefore + 1}]](#`;
                    signRight = ")";
                }
            }
            text = text.slice(0, mark[0] + offset)
                + signLeft
                + text.slice(mark[0] + offset, mark[1] + offset)
                + signRight
                + text.slice(mark[1] + offset);
            offset += signLeft.length + signRight.length;
        }

        if (decos.has("math") && text.trim() !== "") text = `$$${text}$$` + (line.isLabelled && referenced.has(line.label) ? ` {#${line.labelType}:${line.label}}` : "");
        else if (decos.has("reference")) text = `${line.sameTypeLabelsBefore + 1}. <span id="${line.label}"></span>` + text;
        let lastLine = content.at(-1);
        if (decos.has("h1")) text = "# " + text;
        // else if (decos.has("small")) text = "<small>" + text + "</small>";
        else if (decos.has("h2")) text = "## " + text;
        else if (decos.has("h3")) text = "### " + text;
        else if (decos.has("h4")) text = "#### " + text;
        else if (decos.has("h5")) text = "##### " + text;
        else if (decos.has("h6")) text = "###### " + text;
        else if (decos.has("underline")) text = "<u>" + text + "</u>";
        else if (decos.has("subtitle")) text = "\\begin{subtitle}" + text + "\\end{subtitle}";
        else if (decos.has("link")) {
            let url = encodeURIComponent(getUrl(line.text.trim()).href);
            let description = line.text.trim().split(" ").slice(1).join(" ").trim();
            if (!description && line.isLabelled && referenced.has(line.label)) description = "Figure";

            text = `![${description}](${Environment.url}proxy-image?url=${url}){${line.isLabelled && referenced.has(line.label)
                ? `#${line.labelType}:${line.label} `
                : ""
                }width=70%}`;
            // text = "![](" + (Environment.url + `proxy-image?url=${url}`) + "){width=70%}";
            insertEmptyLineInFront = true;
            text += "\n";
        }

        if (["$"].includes(lastLine.charAt(lastLine.length - 1)) && !["$"].includes(lastLine.charAt(lastLine.length - 2))) insertEmptyLineInFront = true;
        text = text.split("$").map((e, j) => j % 2 ? e.trim() : e).join("$");

        // for (let j = 0; j < editor.doc.line(i).tabs.full || 0; j++) text = "\t" + text;

        if (text[0] == "#") insertEmptyLineInFront = true;
        if (!decos.has("math")) insertEmptyLineInFront = true // TODO: experimental
        if (text[0] == "|" && text.trim()[text.trim().length - 1] == "|") insertEmptyLineInFront = false;
        for (let j = 0; j < line.tabs.full || 0; j++) text = "\t" + text;
        if (insertEmptyLineInFront && lastLine.trim() != "") text = "\n" + text;

        content.push(text);
    }

    content = content.join("\n");
    content = content.replaceAll("⇒", " $\\implies$ ");
    content = content.replaceAll("→", " $\\rightarrow$ ");
    content = content.replaceAll("⇐", " $\\Leftarrow$ ");
    content = content.replaceAll("←", " $\\leftarrow$ ");
    content = content.replaceAll("⇔", " $\\Longleftrightarrow$ ");
    content = content.replaceAll("↔", " $\\longleftrightarrow$ ");
    content = content.replaceAll("↦", " $\\mapsto$ ");
    content = content.replaceAll("↤", " $\\mapsfrom$ ");

    console.log("markdown: \n", content);
    return content;
}
window.exportToMD = exportToMD;

let platform;
if (navigator.platform.toUpperCase().includes("MAC")) platform = "mac";
if (navigator.platform.toUpperCase().includes("WIN")) platform = "windows";

const key = {
    metaKey: (e) => platform == "mac" ? e.metaKey : e.ctrlKey,
    altKey: (e) => e.altKey,
    ctrlKey: (e) => platform == "mac" ? e.ctrlKey : e.metaKey,
    shiftKey: (e) => e.shiftKey,
};

const saveState = () => {
    let registers = [];
    for (let reg in window.state.registers) registers.push({ name: window.state.registers[reg].name, content: window.state.registers[reg].content });
    let state = {
        registers,
        settings: JSON.parse(JSON.stringify(window.state.settings)),
        pwd: window.state.pwd,
    };
    localStorage.setItem('state', JSON.stringify(state));
}

const getUrl = (link) => {
    let url = new URL(link.trim().split(" ")[0], Environment.url);
    if (Environment.url.includes(url.origin) && url.pathname.includes("view/")) url.attachmentUrl = url.pathname.split("/").at(-1);
    return url;
}

const estimateHeight = (line) => {
    let estimate = 35;
    if (line.decos.has("link")) estimate += 450;
    if (line.decos.has("math")) estimate += 30;
    return estimate;
}

const measureHeight = (line) => {
    if (!line.isRendered || !line.element?.isConnected) return estimateHeight(line);
    let height = line.element.getBoundingClientRect().height;
    // if (line.element.DM?.isConnected) height += line.element.DM.getBoundingClientRect().height;
    // if (line.element.imgWrapper?.isConnected) height += line.element.imgWrapper.getBoundingClientRect().height;
    return height;
}

const getViewportMargins = () => window.innerHeight;

const isLineInViewport = (line, scrollY = line.editor.elements.editor.scrollTop) => {
    if (line.verticalOffset + line.height >= scrollY - getViewportMargins()
        && line.verticalOffset < scrollY + window.innerHeight + getViewportMargins()) return true;
    return false;
}

const snapshotCarets = (editor) => {
    return editor.input.caret.carets.map(e => e.fixedEnd != undefined ? [e.position.index, e.fixedEnd.index] : e.position.index)
}

const _parseHotkey = (hotkey) => {
    const parts = hotkey.split("+");

    const result = [];

    const macMap = {
        M: "⌘",
        A: "⌥",
        C: "⌃",
        S: "⇧"
    };

    const winMap = {
        M: "Ctrl",   // meta → ctrl on windows
        A: "Alt",
        C: "Win",
        S: "Shift"
    };

    const keyMapMac = {
        Enter: "↩",
        Tab: "⇥",
        Backspace: "⌫",
        Escape: "⎋",
        ArrowUp: "↑",
        ArrowDown: "↓",
        ArrowLeft: "←",
        ArrowRight: "→",
        Space: "␣"
    };

    const keyMapWin = {
        Enter: "Enter",
        Tab: "Tab",
        Backspace: "Backspace",
        Escape: "Esc",
        ArrowUp: "↑",
        ArrowDown: "↓",
        ArrowLeft: "←",
        ArrowRight: "→",
        Space: "Space"
    };

    for (let part of parts) {
        // modifier
        if (["M", "A", "C", "S"].includes(part)) {
            result.push(platform == "mac" ? macMap[part] : winMap[part]);
            continue;
        }

        // key
        const key = platform == "mac"
            ? (keyMapMac[part] || part)
            : (keyMapWin[part] || part);

        result.push(key.length === 1 ? key.toUpperCase() : key);
    }

    return result.join("");
}

const parseHotkey = (hotkey) => {
    if (platform !== "mac" && platform !== "windows") return "";
    return Array.isArray(hotkey) ? hotkey.map(e => _parseHotkey(e)).join(", ") : _parseHotkey(hotkey);
}

const fuzzyFind = (string = "", array) => {
    string = string.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

    return array
        .map(e => {
            const name = e.name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
            let score = 0;
            if (string[0] !== "." && name[0] === ".") return { item: e, score }; // match systemfiles only if query starts with "."
            if (name === string) score += 10;
            else if (name.startsWith(string)) score += 5;

            let index = 0;
            for (const char of string) {
                let lastIndex = index;
                index = name.indexOf(char, index);
                if (index === -1) {
                    score = 0;
                    break;
                }
                index++;
                score += lastIndex === 0 ? 1 : 1 / (index - lastIndex);
            }

            return { item: e, score };
        })
        .filter(r => r.score > 0) // only matches
        .sort((a, b) => b.score - a.score)
        .map(e => e.item);
}

let exportToPdf = async (editor = window.editor, options = {}) => {
    let markdown = await exportToMD(editor, options);
    markdown = markdown
        .replaceAll(Environment.url, "http://bluebook:3000/")
    // .replaceAll("&", "\\&");

    const convertUnitToSIUnitxCompatible = unit =>
        unit
            .replaceAll(/\s*\\Omega\b/g, '\\ohm')
            .replaceAll(/\s*\\mu\b/g, '\\micro');

    markdown = markdown.replace(
        /\\si(\*?)\{([^{}]*)\}/g,
        (_, star, unit) =>
            `\\si${star}{${convertUnitToSIUnitxCompatible(unit)}}`
    );

    markdown = markdown.replace(
        /\\SI(\*?)\{([^{}]*)\}\{([^{}]*)\}/g,
        (_, star, value, unit) =>
            `\\SI${star}{${value}}{${convertUnitToSIUnitxCompatible(unit)}}`
    );

    const response = await window.state.sendRequest("compile", {
        method: "POST",
        body: JSON.stringify({ id: editor.fileId, markdown, preamble: options.preamble }),
        headers: { "Content-Type": "application/json" },
    });

    const pdf = await response.blob();

    const url = URL.createObjectURL(pdf);
    const a = document.createElement("a");
    a.href = url;
    a.download = (window.state.files.find(e => e.id == editor.fileId)?.name.split("/").at(-1) || editor.fileId || "document") + ".pdf";
    a.click();
    URL.revokeObjectURL(url);

    return pdf;
}

export {
    nodeSizes,
    treeWalkerIgnore,
    generateUniqueLabel,
    checkTreeStructure,
    getColumnAt,
    findXIndicesInLine,
    getVisualLineAt,
    exportFile,
    nodeAt,
    exportToMD,
    key,
    saveState,
    getUrl,
    estimateHeight,
    measureHeight,
    isLineInViewport,
    getViewportMargins,
    nodeInLineAtColumn,
    snapshotCarets,
    parseHotkey,
    exportToHTML,
    // exportToLaTeX,
    fuzzyFind,
    exportToPdf
};
