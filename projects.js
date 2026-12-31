const STORAGE_KEY = "pystudio_2_projects";

let projects = [];

function createId() {
    return crypto.randomUUID();
}

function saveStorage() {
    localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(projects)
    );
}

function validName(name) {
    return (
        typeof name === "string" &&
        name.trim().length > 0 &&
        !/[\\/:*?"<>|]/.test(name) &&
        name.trim() === name &&
        name !== "." &&
        name !== ".."
    );
}

function normalizePath(path) {
    return String(path || "")
        .split("/")
        .filter(Boolean)
        .join("/");
}

function migrateProjects(data) {
    return data.map(project => {
        if (Array.isArray(project.files)) {
            return project;
        }

        return {
            id: project.id || createId(),
            name: project.name || "MyProject",
            files: [{
                id: createId(),
                name: "main.py",
                path: "main.py",
                code: project.code || ""
            }]
        };
    });
}

try {
    const data = JSON.parse(
        localStorage.getItem(STORAGE_KEY) || "[]"
    );

    projects = migrateProjects(data);

} catch (error) {
    projects = [];
}

if (!projects.length) {
    projects = [{
        id: "default",
        name: "MyProject",
        files: [{
            id: createId(),
            name: "main.py",
            path: "main.py",
            code: 'print("Hello, PyStudio!")'
        }]
    }];
}

saveStorage();

export function getProjects() {
    return projects;
}

export function getProject(id) {
    return projects.find(
        project => project.id === id
    );
}

export function createProject(name) {
    if (!validName(name)) return null;

    const project = {
        id: createId(),
        name,
        files: [{
            id: createId(),
            name: "main.py",
            path: "main.py",
            code: "# " + name
        }]
    };

    projects.push(project);
    saveStorage();

    return project;
}

export function createFile(projectId, name, path = "") {
    const project = getProject(projectId);

    if (!project || !validName(name)) {
        return null;
    }

    const folderPath = normalizePath(path);

    const filePath = folderPath
        ? folderPath + "/" + name
        : name;

    if (project.files.some(
        file => file.path === filePath
    )) {
        return null;
    }

    if (folderPath) {
        const folderExists = project.files.some(
            file =>
                file.path === folderPath + "/.folder" ||
                file.path.startsWith(folderPath + "/")
        );

        if (!folderExists) return null;
    }

    const file = {
        id: createId(),
        name,
        path: filePath,
        code: ""
    };

    project.files.push(file);
    saveStorage();

    return file;
}

export function getFile(projectId, fileId) {
    const project = getProject(projectId);

    if (!project) return null;

    return project.files.find(
        file => file.id === fileId
    );
}

export function saveFile(projectId, fileId, code) {
    const file = getFile(projectId, fileId);

    if (!file) return false;

    file.code = code;
    saveStorage();

    return true;
}

export function renameFile(projectId, fileId, newName) {
    const project = getProject(projectId);
    const file = getFile(projectId, fileId);

    if (
        !project ||
        !file ||
        !validName(newName) ||
        file.path.endsWith("/.folder")
    ) {
        return false;
    }

    const parts = file.path.split("/");

    parts[parts.length - 1] = newName;

    const newPath = parts.join("/");

    if (project.files.some(
        item =>
            item.path === newPath &&
            item.id !== fileId
    )) {
        return false;
    }

    file.name = newName;
    file.path = newPath;

    saveStorage();

    return true;
}

export function renameFolder(projectId, folderPath, newName) {
    const project = getProject(projectId);

    folderPath = normalizePath(folderPath);

    if (
        !project ||
        !folderPath ||
        !validName(newName)
    ) {
        return false;
    }

    const parent = folderPath.includes("/")
        ? folderPath.slice(0, folderPath.lastIndexOf("/"))
        : "";

    const newFolderPath = parent
        ? parent + "/" + newName
        : newName;

    if (newFolderPath === folderPath) {
        return false;
    }

    const affected = project.files.filter(
        file =>
            file.path === folderPath + "/.folder" ||
            file.path.startsWith(folderPath + "/")
    );

    if (!affected.length) return false;

    const unaffected = project.files.filter(
        file => !affected.includes(file)
    );

    const updatedPaths = affected.map(
        file =>
            newFolderPath +
            file.path.slice(folderPath.length)
    );

    if (
        updatedPaths.some(path =>
            unaffected.some(file => file.path === path)
        ) ||
        new Set(updatedPaths).size !== updatedPaths.length
    ) {
        return false;
    }

    affected.forEach((file, index) => {
        file.path = updatedPaths[index];

        file.name = file.path.endsWith("/.folder")
            ? file.path.split("/").slice(-2, -1)[0]
            : file.path.split("/").pop();
    });

    saveStorage();

    return true;
}

export function deleteFile(projectId, fileId) {
    const project = getProject(projectId);

    if (!project) return false;

    const before = project.files.length;

    project.files = project.files.filter(
        file => file.id !== fileId
    );

    if (project.files.length === before) {
        return false;
    }

    saveStorage();

    return true;
}

export function createFolder(projectId, folderPath) {
    const project = getProject(projectId);

    if (!project) return false;

    folderPath = normalizePath(folderPath);

    if (!folderPath) return false;

    const parts = folderPath.split("/");

    if (parts.some(part => !validName(part))) {
        return false;
    }

    if (project.files.some(
        file =>
            file.path === folderPath + "/.folder" ||
            file.path === folderPath
    )) {
        return false;
    }

    const parent = parts.slice(0, -1).join("/");

    if (parent) {
        const parentExists = project.files.some(
            file =>
                file.path === parent + "/.folder" ||
                file.path.startsWith(parent + "/")
        );

        if (!parentExists) return false;
    }

    project.files.push({
        id: createId(),
        name: parts[parts.length - 1],
        path: folderPath + "/.folder",
        code: ""
    });

    saveStorage();

    return true;
}

export function deleteFolder(projectId, folderPath) {
    const project = getProject(projectId);

    if (!project) return false;

    folderPath = normalizePath(folderPath);

    if (!folderPath) return false;

    const prefix = folderPath + "/";

    const before = project.files.length;

    project.files = project.files.filter(
        file =>
            file.path !== folderPath &&
            !file.path.startsWith(prefix)
    );

    if (project.files.length === before) {
        return false;
    }

    saveStorage();

    return true;
}

export function deleteProject(projectId) {
    const before = projects.length;

    if (before <= 1) return false;

    projects = projects.filter(
        project => project.id !== projectId
    );

    if (projects.length === before) return false;

    saveStorage();
    return true;
}
export function replaceProjects(newProjects) {
    if (!Array.isArray(newProjects)) {
        return false;
    }
    
    projects = newProjects;
    
    saveStorage();
    
    return true;
}