import { Crepe, replaceAll, sinkListItemCommand, liftListItemCommand, callCommand, commonmark, gfm } from './milkdown.mjs';
import type { TopBarFeatureConfig } from '@milkdown/crepe/feature/top-bar';

declare global
{
    export function saveLocally(recipe: Recipe | null): void;
    export const Swal: any;
    var adminAuthReady: Promise<boolean>;
    var triggerCoverUpload: () => void;
    var triggerGalleryUpload: () => void;
    var removeCover: () => void;
    var fetchmold: (ev: Event) => Promise<void>;
    var loadRecipe: (recipe: Recipe) => void;
    var getRecipe: () => Recipe;
    var getRecipeWithBase64Images: () => Promise<Recipe>;
    var uploadPendingImages: (recipe: Recipe) => Promise<void>;
    var commitRecipeRename: (oldFilepath: string, newFilepath: string, recipe: Recipe) => Promise<string>;
    var saveAsDraft: (recipe: Recipe) => Promise<void>;
    var addPrepStep: (focus: boolean) => HTMLLIElement;
    var addtoppings: (focus: boolean) => HTMLLIElement;
    var addAccessory: (focus: boolean) => HTMLLIElement;
    var save: (recipe: Recipe) => Promise<void>;
}

type Recipe = {
    title: string;
    slug: string;
    private: boolean;
    draft: boolean;
    toppings: { quantity: string; unit: string; name: string }[];
    accessories: { name: string; picture: string; url: string }[];
    steps: string[] | string;
    for: string;
    preptime: string;
    resttime: string;
    cooktime: string;
    cover?: string;
    gallery?: string[];
    filepath?: string;
    mold: { name: string; picture: string; url: string };
}

type ImportedItem = {
    name: string;
    picture: string;
    url: string;
    type: 'mold' | 'accessory';
}

type ProcessedImage = {
    blob: Blob;
    filename: string;
    width: number;
    height: number;
};

if (!await adminAuthReady)
    throw new Error('Admin authentication required.');

let token = localStorage.getItem('GITHUB_TOKEN');
if (!token && (token = prompt('Token?')))
    localStorage.setItem('GITHUB_TOKEN', token);

let username = localStorage.getItem('user.name');
if (!username && (username = prompt('user name?')))
    localStorage.setItem('user.name', username);

let usermail = localStorage.getItem('user.email');
if (!usermail && (usermail = prompt('user.email')))
    localStorage.setItem('user.email', usermail);

// const dir = "/{{recette.title|slugify}}"
const root = new URL('../admin/', import.meta.url);
const importedItemsPromise = fetch(new URL('imported-items.json', root))
    .then(async response =>
    {
        console.log('[imported-items] fetch', response.url, response.status);
        return response.ok ? await response.json() as ImportedItem[] : [];
    })
    .then(items =>
    {
        console.log('[imported-items] loaded', items.length);
        return items;
    })
    .catch(error =>
    {
        console.error('[imported-items] fetch failed', error);
        return [] as ImportedItem[];
    });

await Notification.requestPermission();

const coverImageEl = document.querySelector<HTMLImageElement>('.cover-image');
const galleryGridEl = document.querySelector('.gallery-grid');
const isGalleryEditor = !!document.querySelector('.gallery-editor');
let galleryImages: string[] = [];
let originalFilepath: string | undefined;
let pendingCoverFile: { file: File, blobUrl?: string } | undefined | null = null;
const pendingGalleryFiles = new Map<string, File>();

function isBlobUrl(url: unknown)
{
    return typeof url === 'string' && url.startsWith('blob:');
}

function slugifyTitle(title: string)
{
    return title
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[ ’']+/g, '-')
        .replace(/-+/g, '-')
        .toLowerCase();
}

function getRecipeSlug()
{
    const title = document.querySelector('h1')?.innerText?.trim();

    if (!title)
        return '';

    return slugifyTitle(title);
}

function safeFilename(name: string)
{
    return name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase();
}

function notifyError(message: string)
{
    if (Swal?.fire)
        Swal.fire({
            title: 'Erreur',
            text: message,
            icon: 'error'
        });
    else
        alert(message);
}

function renderCover(coverImageUrl: string)
{
    if (!coverImageEl)
        return;

    if (coverImageUrl)
    {
        if (window.location.hostname == 'localhost' && coverImageUrl.startsWith('/assets/'))
            fetch(coverImageUrl, { method: 'HEAD' }).then(res =>
            {
                if (!res.ok)
                    coverImageUrl =
                        'https://github.com/npenin/anne/blob/master' +
                        coverImageUrl +
                        '?raw=true';

                coverImageEl.src = coverImageUrl;
            });
        else
            coverImageEl.src = coverImageUrl;
    }
    else
    {
        coverImageEl.removeAttribute('src');
    }
}

function renderGallery(images: string[])
{
    if (!galleryGridEl)
        return;

    galleryImages = Array.isArray(images) ? images : [];
    galleryGridEl.innerHTML = '';

    galleryImages.forEach((url, index) =>
    {
        const figure = document.createElement('figure');
        const img = document.createElement('img');

        img.src = url;
        img.loading = 'lazy';
        img.alt = 'Photo de la recette';

        figure.appendChild(img);

        if (isGalleryEditor)
        {
            const removeBtn = document.createElement('button');

            removeBtn.type = 'button';
            removeBtn.classList.add('remove-photo');
            removeBtn.innerHTML = '<i class="fa fa-trash"></i>';

            removeBtn.addEventListener('click', () =>
            {
                if (isBlobUrl(url))
                {
                    const file = pendingGalleryFiles.get(url);
                    pendingGalleryFiles.delete(url);

                    if (file)
                        URL.revokeObjectURL(url);
                }

                galleryImages.splice(index, 1);
                renderGallery(galleryImages);
                saveLocally();
            });

            figure.appendChild(removeBtn);
        }

        galleryGridEl.appendChild(figure);
    });
}

/**
 * Loads an image in the browser.
 *
 * When the image is subsequently drawn to a canvas, the browser applies
 * the EXIF orientation while decoding it. The canvas export then strips
 * all EXIF metadata, including GPS data.
 */
function loadImage(file: Blob): Promise<HTMLImageElement>
{
    return new Promise((resolve, reject) =>
    {
        const url = URL.createObjectURL(file);
        const image = new Image();

        image.onload = () =>
        {
            URL.revokeObjectURL(url);
            resolve(image);
        };

        image.onerror = () =>
        {
            URL.revokeObjectURL(url);
            reject(new Error('Impossible de lire l’image.'));
        };

        image.src = url;
    });
}

/**
 * Resizes and re-encodes an image entirely client-side.
 *
 * Drawing the source image to a canvas and exporting it removes the
 * original EXIF metadata, including GPS coordinates.
 */
async function processImage(
    file: Blob,
    options: {
        maxWidth: number;
        maxHeight: number;
        quality?: number;
    }
): Promise<ProcessedImage>
{
    const image = await loadImage(file);

    const scale = Math.min(
        1,
        options.maxWidth / image.naturalWidth,
        options.maxHeight / image.naturalHeight
    );

    const width = Math.round(image.naturalWidth * scale);
    const height = Math.round(image.naturalHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');

    if (!ctx)
        throw new Error('Impossible de créer le contexte graphique.');

    ctx.drawImage(image, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) =>
    {
        canvas.toBlob(
            result =>
            {
                if (result)
                    resolve(result);
                else
                    reject(new Error('Impossible de convertir l’image.'));
            },
            'image/jpeg',
            options.quality ?? 0.85
        );
    });

    return {
        blob,
        filename: 'image.jpg',
        width,
        height
    };
}

async function uploadFileToGithub(
    pathInRepo: string,
    contentBase64: string,
    message: string
)
{
    const apiPath = pathInRepo.replace(/^\/+/, '');

    let res = await fetch(
        'https://api.github.com/repos/npenin/anne/contents/' + apiPath,
        {
            headers: {
                accept: 'application/vnd.github+json',
                authorization: 'Bearer ' + token,
                'X-GitHub-Api-Version': '2022-11-28'
            },
            method: 'GET'
        }
    );

    let sha;

    if (res.ok)
        sha = (await res.json()).sha;
    else if (res.status !== 404)
        throw new Error(await res.text());

    const body: {
        message: string;
        committer: {
            name: string | null;
            email: string | null;
        };
        content: string;
        sha?: string;
    } = {
        message,
        committer: {
            name: localStorage.getItem('user.name'),
            email: localStorage.getItem('user.email')
        },
        content: contentBase64,
        sha: undefined
    };

    if (sha)
        body.sha = sha;

    res = await fetch(
        'https://api.github.com/repos/npenin/anne/contents/' + apiPath,
        {
            headers: {
                accept: 'application/vnd.github+json',
                authorization: 'Bearer ' + token,
                'X-GitHub-Api-Version': '2022-11-28'
            },
            method: 'PUT',
            body: JSON.stringify(body)
        }
    );

    if (!res.ok)
        throw new Error(await res.text());

    return res.json();
}

function fileToBase64(file: Blob): Promise<string>
{
    return new Promise((resolve, reject) =>
    {
        const reader = new FileReader();

        reader.onload = () =>
        {
            const result = reader.result?.toString() || '';
            const base64 = result.split(',')[1];

            resolve(base64 || '');
        };

        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

async function handleCoverUpload(file: File)
{
    const slug = getRecipeSlug();

    if (!slug)
    {
        notifyError('Renseignez le titre de la recette avant de téléverser une couverture.');
        return;
    }

    // Covers are resized to at most 1200x1200 and converted to JPEG.
    // This also removes all EXIF metadata, including GPS coordinates.
    const processed = await processImage(file, {
        maxWidth: 1200,
        maxHeight: 1200,
        quality: 0.85
    });

    const processedFile = new File(
        [processed.blob],
        `${safeFilename(file.name).replace(/\.[^.]+$/, '')}.jpg`,
        {
            type: 'image/jpeg',
            lastModified: Date.now()
        }
    );

    if (pendingCoverFile?.blobUrl)
        URL.revokeObjectURL(pendingCoverFile.blobUrl);

    const blobUrl = URL.createObjectURL(processedFile);

    pendingCoverFile = {
        file: processedFile,
        blobUrl
    };

    renderCover(blobUrl);
    saveLocally();
}

async function handleGalleryUpload(files: (Blob | MediaSource)[])
{
    const slug = getRecipeSlug();

    if (!slug)
    {
        notifyError('Renseignez le titre de la recette avant de téléverser des photos.');
        return;
    }

    const processedFiles: File[] = [];

    for (const file of files)
    {
        // Gallery images are allowed to be larger than covers.
        // Maximum 2048x2048, EXIF/GPS stripped.
        const processed = await processImage(file as Blob, {
            maxWidth: 2048,
            maxHeight: 2048,
            quality: 0.85
        });

        const originalName =
            file instanceof File
                ? file.name
                : 'photo';

        processedFiles.push(
            new File(
                [processed.blob],
                `${safeFilename(originalName).replace(/\.[^.]+$/, '')}.jpg`,
                {
                    type: 'image/jpeg',
                    lastModified: Date.now()
                }
            )
        );
    }

    const blobUrls = processedFiles.map(file =>
        URL.createObjectURL(file)
    );

    const currentGallery =
        Array.isArray(getRecipe().gallery)
            ? getRecipe().gallery!.filter(Boolean)
            : [];

    currentGallery.push(...blobUrls);

    blobUrls.forEach((blobUrl, index) =>
    {
        pendingGalleryFiles.set(blobUrl, processedFiles[index]);
    });

    renderGallery(currentGallery);
    saveLocally();
}

const coverInput = document.querySelector<HTMLInputElement>('#coverUpload');
if (coverInput)
    coverInput.addEventListener('change', async (ev: any) =>
    {
        const file: File = ev.target.files?.[0];

        if (!file)
            return;

        try
        {
            await handleCoverUpload(file);
        }
        catch (error: any)
        {
            notifyError(error.message || 'Erreur lors du téléversement de la couverture.');
        }

        ev.target.value = '';
    });

const galleryInput = document.querySelector<HTMLInputElement>('#galleryUpload');
if (galleryInput)
    galleryInput.addEventListener('change', async (ev: any) =>
    {
        const files: File[] =
            Array.from(ev.target.files || []);

        if (!files.length)
            return;

        try
        {
            await handleGalleryUpload(files);
        }
        catch (error: any)
        {
            notifyError(error.message || 'Erreur lors du téléversement des photos.');
        }

        ev.target.value = '';
    });

globalThis.triggerCoverUpload = function triggerCoverUpload()
{
    coverInput?.click();
};

globalThis.triggerGalleryUpload = function triggerGalleryUpload()
{
    galleryInput?.click();
};

globalThis.removeCover = function removeCover()
{
    if (pendingCoverFile?.blobUrl)
        URL.revokeObjectURL(pendingCoverFile.blobUrl);

    pendingCoverFile = null;
    renderCover('');
    saveLocally();
};

dynamic(document.querySelector('.info>.mold>.name')!, {
    Enter(ev)
    {
        fetchmold(ev)
            .then(() => ev.target.blur())
            .then(() => saveLocally());
    }
}
);

globalThis.loadRecipe = function (recipe: Recipe)
{
    originalFilepath = recipe.filepath || originalFilepath;
    document.querySelector('h1')!.innerText = recipe.title;
    document.querySelector<HTMLInputElement>('input[name="private"]')!.checked = recipe.private;
    document.querySelector<HTMLInputElement>('input[name="draft"]')!.checked = recipe.draft;
    document.querySelector<HTMLElement>('.info .count')!.innerText = recipe.for;
    document.querySelector<HTMLElement>('.info .preptime')!.innerText = recipe.preptime;
    document.querySelector<HTMLElement>('.info .resttime')!.innerText = recipe.resttime;
    document.querySelector<HTMLElement>('.info .cooktime')!.innerText = recipe.cooktime;
    document.querySelector<HTMLElement>('.info .mold>.name')!.innerText = recipe.mold?.name;
    document.querySelector<HTMLImageElement>('.info .mold>a>img')!.src = recipe.mold?.picture;
    document.querySelector<HTMLAnchorElement>('.info .mold>a')!.href = recipe.mold?.url;
    recipe.toppings?.forEach(t =>
    {
        const li = addtoppings(false);
        li.querySelector<HTMLElement>('.quantity')!.innerText = t.quantity;
        li.querySelector<HTMLElement>('.unit')!.innerText = t.unit;
        li.querySelector<HTMLElement>('.topping')!.innerText = t.name;
    })
    recipe.accessories?.forEach(a =>
    {
        const li = addAccessory(false);
        li.querySelector<HTMLElement>('.name')!.innerText = a.name;
        li.querySelector<HTMLImageElement>('img')!.src = a.picture;
        li.querySelector<HTMLAnchorElement>('a')!.href = a.url;
    })

    if (typeof recipe.steps === 'string')
    {
        // After crepe.create() has resolved, call:
        editor.editor.action(replaceAll(mdSteps = recipe.steps));
    }
    else
    {
        recipe.steps?.forEach(t =>
        {
            const li = addPrepStep(false);
            li.innerText = t;
        });
    }

    pendingCoverFile = null;
    pendingGalleryFiles.clear();
    galleryImages = Array.isArray(recipe.gallery) ? recipe.gallery.filter(Boolean) : [];
    renderCover(recipe.cover || '');
    renderGallery(galleryImages);

    document.querySelectorAll<HTMLElement>('.toolbar i').forEach(el => el.style.visibility = 'visible')
}

let mdSteps = '';

const editor: Crepe = new Crepe({
    root: '#steps',
    features: {
        [Crepe.Feature.TopBar]: true,
    },
    featureConfigs: {
        [Crepe.Feature.TopBar]: {
            buildTopBar: (builder) =>
            {
                builder.addGroup('indent', 'Indentation').addItem('left', {
                    icon: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg" role="img">
  <title>Outdent</title>
  <line x1="10" y1="6" x2="20" y2="6"/>
  <line x1="10" y1="12" x2="17" y2="12"/>
  <line x1="10" y1="18" x2="20" y2="18"/>
  <line x1="8" y1="12" x2="3" y2="12"/>
  <polyline points="7,8 3,12 7,16"/>
</svg>`,
                    active: () => false,
                    onRun()
                    {
                        return outdent(editor);
                    }
                })
                    .addItem('right', {
                        icon: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg" role="img">
  <title>Indent</title>
  <line x1="10" y1="6" x2="20" y2="6"/>
  <line x1="10" y1="12" x2="17" y2="12"/>
  <line x1="10" y1="18" x2="20" y2="18"/>
  <line x1="3" y1="12" x2="8" y2="12"/>
  <polyline points="4,8 8,12 4,16"/>
</svg>`,
                        active: () => false,
                        onRun()
                        {
                            return indent(editor);
                        }
                    });
            }
        } as TopBarFeatureConfig
    }
});


// returns true if it actually did something, false if the cursor
// wasn't inside a list item (so it's safe to call unconditionally)
export function outdent(crepe: Crepe)
{
    return !!crepe.editor.action(callCommand(liftListItemCommand.key));
}

export function indent(crepe: Crepe)
{
    return !!crepe.editor.action(callCommand(sinkListItemCommand.key));
}
editor.editor.use(commonmark).use(gfm)
editor.on((listener: any) => listener.markdownUpdated((ctx: any, markdown: string) => { mdSteps = markdown; saveLocally(); }));
await editor.create();

document.querySelector('.mold')!.addEventListener('click', () => document.querySelector<HTMLElement>('.info>.mold>.name')!.focus());
async function fetchmold(ev: Event)
{
    const input = ev.target as HTMLElement;
    const type = input.closest('.info') ? 'mold' : 'accessory';
    const importedItem = (await importedItemsPromise).find(item => item.type === type && item.name === input.innerText.trim());

    if (importedItem)
    {
        applyImportedItem(input.closest('.mold')!, importedItem);
        return;
    }

    const res = await fetch(
        new URL(
            input.innerText
                .replace(
                    'https://boutique.guydemarle.com',
                    'https://d2quloop9d8ihx.cloudfront.net'
                ),
            root
        )
    );

    const content = res.text();
    const dummy = document.createElement('div');

    dummy.innerHTML = await content;

    const meta = Object.fromEntries(
        Array.from(dummy.querySelectorAll('meta'))
            .filter(v =>
                v.attributes.getNamedItem('property')
            )
            .map(v => [
                v.attributes.getNamedItem('property')!.value,
                v.attributes.getNamedItem('content')!.value
            ])
    );

    const gallerie = JSON.parse(dummy.querySelector<HTMLElement>('#fancy')!.dataset.gallerie!);
    const productImages = gallerie
        .map((image: any) => image.imgThumbnail || image.img || image.url)
        .filter(Boolean);
    meta['og:image'] = productImages[0];
    meta['og:title'] = gallerie[0].legend;

    dummy.remove();

    input.innerText =
        meta['og:title'];

    const productImage = input
        .parentNode!
        .querySelector<HTMLImageElement>('img')!;
    productImage.src = meta['og:image'];
    setupImagePicker(productImage, productImages);

    input
        .parentNode!
        .querySelector('a')!
        .href = meta['og:url'] || new URL(
            (ev.target as HTMLElement)
                .innerText
                .replace(
                    'https://boutique.guydemarle.com',
                    'https://d2quloop9d8ihx.cloudfront.net'
                ),
            root
        ).toString();
}

globalThis.fetchmold = fetchmold;

export function getRecipe(): Recipe
{
    return {
        title: document.querySelector('h1')!.innerText,
        slug: getRecipeSlug(),
        private: document.querySelector<HTMLInputElement>('input[name="private"]')!.checked,
        draft: document.querySelector<HTMLInputElement>('input[name="draft"]')!.checked,
        toppings: Array.from(document.querySelectorAll('.toppings li')).map(li => ({
            quantity: li.querySelector<HTMLElement>('.quantity')!.innerText,
            unit: li.querySelector<HTMLElement>('.unit')!.innerText,
            name: li.querySelector<HTMLElement>('.topping')!.innerText
        })),
        accessories: Array.from(document.querySelectorAll('.accessories > ul > li')).map(span => ({
            name: span.querySelector<HTMLElement>('.name')!.innerText,
            picture: span.querySelector<HTMLImageElement>('img')!.src,
            url: span.querySelector<HTMLAnchorElement>('a')!.href,
        })),
        steps: mdSteps || Array.from(document.querySelectorAll<HTMLElement>('.steps li')).map(li => li.innerText),
        for: document.querySelector<HTMLElement>('.info .count')!.innerText,
        preptime: document.querySelector<HTMLElement>('.info .preptime')!.innerText,
        resttime: document.querySelector<HTMLElement>('.info .resttime')!.innerText,
        cooktime: document.querySelector<HTMLElement>('.info .cooktime')!.innerText,
        cover: document.querySelector<HTMLImageElement>('.cover-image')!.src,
        gallery: galleryImages,
        mold: {
            name: document.querySelector<HTMLElement>('.info>.mold>.name')!.innerText,
            picture: document.querySelector<HTMLImageElement>('.info>.mold>a>img')!.src,
            url: document.querySelector<HTMLAnchorElement>('.info>.mold>a')!.href,
        },
    };
}

async function blobToBase64(blobUrl: string): Promise<string>
{
    const response = await fetch(blobUrl);
    const blob = await response.blob();

    return fileToBase64(blob);
}

export async function getRecipeWithBase64Images()
{
    const recipe = getRecipe();

    // Convert cover blob to base64
    if (recipe.cover && isBlobUrl(recipe.cover))
        recipe.cover = await blobToBase64(recipe.cover);

    // Convert gallery blobs to base64
    if (Array.isArray(recipe.gallery))
    {
        recipe.gallery = await Promise.all(
            recipe.gallery.map(async url =>
            {
                if (url && isBlobUrl(url))
                    return await blobToBase64(url);

                return url;
            })
        );
    }

    return recipe;
}

function saveLocally()
{
    getRecipeWithBase64Images()
        .then(recipe => globalThis.saveLocally(recipe));
}

async function commitRecipeRename(oldFilepath: string, newFilepath: string, recipe: Recipe): Promise<string>
{
    const apiUrl = 'https://api.github.com/repos/npenin/anne';
    const headers = {
        accept: 'application/vnd.github+json',
        authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2022-11-28',
        'content-type': 'application/json'
    };
    const request = async (path: string, method: string, body?: unknown) =>
    {
        const response = await fetch(apiUrl + path, {
            headers,
            method,
            body: body ? JSON.stringify(body) : undefined
        });

        if (!response.ok)
            throw new Error(await response.text());

        return await response.json();
    };
    const reference = await request('/git/ref/heads/master', 'GET');
    const parentSha = reference.object.sha;
    const parentCommit = await request('/git/commits/' + parentSha, 'GET');
    const committer = {
        name: localStorage.getItem('user.name'),
        email: localStorage.getItem('user.email')
    };
    const tree = await request('/git/trees', 'POST', {
        base_tree: parentCommit.tree.sha,
        tree: [
            {
                path: `recettes/${newFilepath}.json`,
                mode: '100644',
                type: 'blob',
                content: JSON.stringify(recipe, null, 4)
            },
            {
                path: `recettes/${oldFilepath}.json`,
                mode: '100644',
                type: 'blob',
                sha: null
            }
        ]
    });
    const commit = await request('/git/commits', 'POST', {
        message: 'rename ' + recipe.title,
        tree: tree.sha,
        parents: [parentSha],
        committer
    });

    await request('/git/refs/heads/master', 'PATCH', { sha: commit.sha });

    return commit.sha;
}

type BuildResult = { state: 'success' | 'failure' | 'timeout'; url?: string; conclusion?: string };

async function waitForBuild(sha: string, onStatus: (text: string) => void): Promise<BuildResult>
{
    const deadline = Date.now() + 10 * 60 * 1000;
    const headers = {
        accept: 'application/vnd.github+json',
        authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2022-11-28'
    };

    while (Date.now() < deadline)
    {
        try
        {
            const res = await fetch(
                `https://api.github.com/repos/npenin/anne/actions/runs?head_sha=${sha}`,
                { headers }
            );

            if (res.ok)
            {
                const run = (await res.json()).workflow_runs?.[0];

                if (!run)
                    onStatus('En attente du démarrage du build...');
                else if (run.status === 'completed')
                    return run.conclusion === 'success'
                        ? { state: 'success', url: run.html_url }
                        : { state: 'failure', url: run.html_url, conclusion: run.conclusion };
                else
                    onStatus(run.status === 'queued' ? 'Build en file d\'attente...' : 'Build en cours...');
            }
        }
        catch { /* erreur réseau transitoire : on réessaie */ }

        await new Promise(resolve => setTimeout(resolve, 3000));
    }

    return { state: 'timeout' };
}

async function uploadPendingImages(recipe: Recipe): Promise<Recipe>
{
    const slug = recipe.slug || getRecipeSlug();

    if (!slug)
        throw new Error('Renseignez le titre de la recette avant de sauvegarder.');

    let updatedCover = recipe.cover;

    if (isBlobUrl(updatedCover))
    {
        if (!pendingCoverFile?.file)
            throw new Error('La couverture en attente est introuvable. Rechargez l\'image.');

        const filename = safeFilename(pendingCoverFile.file.name || 'couverture');
        const targetPath = `/assets/recettes/${slug}/cover-${filename}`;
        const base64 = await fileToBase64(pendingCoverFile.file);
        await uploadFileToGithub('/wwwroot' + targetPath, base64, `cover ${slug}`);
        updatedCover = targetPath;

        renderCover(updatedCover);

        if (pendingCoverFile?.blobUrl)
            URL.revokeObjectURL(
                pendingCoverFile.blobUrl
            );

        pendingCoverFile = null;
    }

    const updatedGallery = [];
    const sourceGallery =
        Array.isArray(recipe.gallery)
            ? recipe.gallery
            : [];

    for (const url of sourceGallery)
    {
        if (!url)
            continue;

        if (isBlobUrl(url))
        {
            const file = pendingGalleryFiles.get(url);

            if (!file)
                throw new Error('Une photo en attente est introuvable. Rechargez l\'image.');

            const filename = safeFilename(file.name || 'photo');
            const uniqueName = `gallery-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${filename}`;
            const targetPath = `wwwroot/assets/recettes/${slug}/${uniqueName}`;
            const base64 = await fileToBase64(file);
            await uploadFileToGithub(targetPath, base64, `gallery ${slug}`);
            updatedGallery.push(`/assets/recettes/${slug}/${uniqueName}`);
            pendingGalleryFiles.delete(url);
        }
        else
        {
            updatedGallery.push(url);
        }
    }

    galleryImages = updatedGallery;
    renderGallery(galleryImages);

    return { ...recipe, cover: updatedCover, gallery: updatedGallery };
}

globalThis.saveAsDraft = async function saveAsDraft()
{
    const recipe = getRecipe();

    globalThis.saveLocally(recipe);

    const filename = `/recettes/${slugifyTitle(recipe.title)}.json`;

    let res = await fetch(
        'https://api.github.com/repos/npenin/anne/contents' +
        filename,
        {
            headers: {
                accept: 'application/vnd.github+json',
                authorization: 'Bearer ' + token,
                'X-GitHub-Api-Version': '2022-11-28'
            },
            method: 'GET'
        }
    );

    res = await fetch(
        'https://api.github.com/repos/npenin/anne/contents' +
        filename,
        {
            headers: {
                accept: 'application/vnd.github+json',
                authorization: 'Bearer ' + token,
                'X-GitHub-Api-Version': '2022-11-28'
            },
            method: 'DELETE',
            body: JSON.stringify({
                message: 'delete ' + recipe.title,
                committer: {
                    name: localStorage.getItem('user.name'),
                    email: localStorage.getItem('user.email')
                },
                sha: (await res.json()).sha
            })
        }
    );

    location.replace('/admin/recette/');
};

globalThis.save = async function save()
{
    document.querySelector<HTMLElement>(
        '.toolbar'
    )!.style.display = 'none';

    let recipe = getRecipe();

    try
    {
        recipe = await uploadPendingImages(recipe);
    }
    catch (error: any)
    {
        notifyError(error.message || 'Erreur lors du téléversement des images.');
        delete (document.querySelector<HTMLElement>('.toolbar')!.style as any).display;
        return;
    }

    const newFilepath = slugifyTitle(recipe.title);
    const filename = `/recettes/${newFilepath}.json`;

    const renamed = !!originalFilepath && originalFilepath !== newFilepath;
    let create = false;
    let res: Response;
    let commitSha: string | undefined;

    if (renamed)
    {
        try
        {
            commitSha = await commitRecipeRename(originalFilepath!, newFilepath, recipe);
            originalFilepath = newFilepath;
            res = new Response(null, { status: 200 });
        }
        catch (error: any)
        {
            notifyError(error.message || 'Erreur lors du renommage de la recette.');
            delete (document.querySelector<HTMLElement>('.toolbar')!.style as any).display;
            return;
        }
    }
    else
    {
        res = await fetch(
            'https://api.github.com/repos/npenin/anne/contents' +
            filename,
            {
                headers: {
                    accept: 'application/vnd.github+json',
                    authorization: 'Bearer ' + token,
                    'X-GitHub-Api-Version': '2022-11-28'
                },
                method: 'GET'
            }
        );

        create = res.status == 404;

        if (create)
        {
            res = await fetch(
                'https://api.github.com/repos/npenin/anne/contents' +
                filename,
                {
                    headers: {
                        accept: 'application/vnd.github+json',
                        authorization: 'Bearer ' + token,
                        'X-GitHub-Api-Version': '2022-11-28'
                    },
                    method: 'PUT',
                    body: JSON.stringify({
                        message: 'create ' + recipe.title,
                        committer: {
                            name: localStorage.getItem('user.name'),
                            email: localStorage.getItem('user.email')
                        },
                        content: btoa(
                            unescape(
                                encodeURIComponent(
                                    JSON.stringify(
                                        recipe,
                                        null,
                                        4
                                    )
                                )
                            )
                        )
                    })
                }
            );
        }
        else
        {
            if (!res.ok)
            {
                Swal.fire({
                    title: 'Probleme lors de la recuperation',
                    text: await res.text()
                });

                return;
            }

            res = await fetch(
                'https://api.github.com/repos/npenin/anne/contents' +
                filename,
                {
                    headers: {
                        accept: 'application/vnd.github+json',
                        authorization: 'Bearer ' + token,
                        'X-GitHub-Api-Version': '2022-11-28'
                    },
                    method: 'PUT',
                    body: JSON.stringify({
                        message: 'update ' + recipe.title,
                        committer: {
                            name: localStorage.getItem('user.name'),
                            email: localStorage.getItem('user.email')
                        },
                        sha: (await res.json()).sha,
                        content: btoa(
                            unescape(
                                encodeURIComponent(
                                    JSON.stringify(
                                        recipe,
                                        null,
                                        4
                                    )
                                )
                            )
                        )
                    })
                }
            );
        }
    }

    if (res.ok)
    {
        if (create || renamed)
        {
            globalThis.saveLocally({
                ...recipe,
                toppings: [],
                steps: [],
                title: ''
            });

            const target = filename.replace('.json', '/');
            const redirect = () => location.replace(target);

            Swal.fire({
                title: 'Recette enregistrée !',
                html: '<span id="build-status">Build en cours...</span>',
                icon: 'success',
                allowOutsideClick: false,
                showConfirmButton: false,
                showCancelButton: true,
                cancelButtonText: 'Aller à la recette sans attendre',
                didOpen: () => Swal.showLoading()
            }).then((result: any) =>
            {
                if (result.dismiss === Swal.DismissReason.cancel)
                    redirect();
            });

            if (!commitSha)
                commitSha = (await res.clone().json().catch(() => null))?.commit?.sha;

            const build = commitSha
                ? await waitForBuild(commitSha, text =>
                {
                    const el = document.getElementById('build-status');
                    if (el) el.textContent = text;
                })
                : { state: 'timeout' } as BuildResult;

            if (build.state === 'success')
                redirect();
            else
                Swal.fire({
                    title: build.state === 'failure' ? 'Le build a échoué' : 'Build non confirmé',
                    icon: 'error',
                    html: build.url
                        ? `<a href="${build.url}" target="_blank" rel="noopener">Voir le build (${build.conclusion})</a>`
                        : 'Impossible de suivre le build.',
                    showCancelButton: true,
                    confirmButtonText: 'Aller à la recette',
                    cancelButtonText: 'Rester ici'
                }).then((result: any) =>
                {
                    if (result.isConfirmed)
                        redirect();
                });
        }
        else
        {
            globalThis.saveLocally(null);

            const restoreToolbar = () =>
                delete (document.querySelector<HTMLElement>('.toolbar')!.style as any).display;

            Swal.fire({
                title: 'Recette enregistrée !',
                html: '<span id="build-status">Build en cours...</span>',
                icon: 'success',
                allowOutsideClick: false,
                showConfirmButton: false,
                showCancelButton: true,
                cancelButtonText: 'Fermer sans attendre',
                didOpen: () => Swal.showLoading(),
                willClose: restoreToolbar
            });

            commitSha = (await res.clone().json().catch(() => null))?.commit?.sha;

            const build = commitSha
                ? await waitForBuild(commitSha, text =>
                {
                    const el = document.getElementById('build-status');
                    if (el) el.textContent = text;
                })
                : { state: 'timeout' } as BuildResult;

            if (build.state === 'success')
                Swal.fire({
                    title: 'Recette publiée !',
                    icon: 'success',
                    timer: 5000,
                    timerProgressBar: true,
                    willClose: restoreToolbar
                });
            else
                Swal.fire({
                    title: build.state === 'failure' ? 'Le build a échoué' : 'Build non confirmé',
                    icon: 'error',
                    html: build.url
                        ? `<a href="${build.url}" target="_blank" rel="noopener">Voir le build (${build.conclusion})</a>`
                        : 'Impossible de suivre le build.',
                    willClose: restoreToolbar
                });
        }

        if ('Notification' in globalThis)
        {
            const notif = await Notification.requestPermission();
            if (notif == "granted")
                new Notification('Recette enregistree');
        }
    }
    else
    {
        Swal.fire({
            title: 'Une erreur s\'est produite',
            timer: 10000,
            timerProgressBar: true,
            icon: 'error',
            text: await res.text()
        });
    }
};

function addAccessory(focus: boolean): HTMLLIElement
{
    const li = document.createElement('li');
    li.classList.add('mold');

    const a = document.createElement('a');
    a.target = '_blank';
    li.appendChild(a);

    const img = document.createElement('img');
    a.appendChild(img);

    const name = document.createElement('span');
    name.classList.add('name');
    name.contentEditable = 'true';
    li.appendChild(name);
    document.querySelector('.accessories>ul')!.appendChild(li);
    dynamic(name, {
        Enter: (ev: Event & { target: HTMLElement }) =>
        {
            if (name.innerText.trim() !== '')
                fetchmold(ev).then(() => ev.target.blur()).then(() => saveLocally());
            else
            {
                li.remove();
                saveLocally();
            }
        }
    });

    if (focus)
        name.focus();

    setupImportedPicker(name, 'accessory');

    return li;
}

globalThis.addAccessory = addAccessory;

function applyImportedItem(container: Element, item: ImportedItem)
{
    const input = container.querySelector<HTMLElement>('.name');
    const image = container.querySelector<HTMLImageElement>('img');
    const link = container.querySelector<HTMLAnchorElement>('a');

    if (input)
        input.innerText = item.name;
    if (image)
        image.src = item.picture;
    if (link)
        link.href = item.url;
}

function setupImagePicker(image: HTMLImageElement, images: string[])
{
    if (image.dataset.hasImagePicker)
    {
        image.dataset.imagePickerImages = JSON.stringify(images);
        return;
    }

    image.dataset.hasImagePicker = 'true';
    image.dataset.imagePickerImages = JSON.stringify(images);
    image.title = 'Choisir une image';
    image.addEventListener('click', event =>
    {
        event.preventDefault();

        const pickerImages: string[] = JSON.parse(image.dataset.imagePickerImages || '[]');
        if (pickerImages.length < 2)
            return;

        document.querySelector('.product-image-menu')?.remove();

        const menu = document.createElement('div');
        menu.className = 'imported-item-menu product-image-menu';
        menu.setAttribute('role', 'listbox');

        pickerImages.forEach(url =>
        {
            const option = document.createElement('button');
            option.type = 'button';
            option.className = 'imported-item-option product-image-option';
            option.setAttribute('role', 'option');

            const thumbnail = document.createElement('img');
            thumbnail.src = url;
            thumbnail.alt = '';
            option.appendChild(thumbnail);
            option.addEventListener('click', () =>
            {
                image.src = url;
                menu.remove();
                saveLocally();
            });
            menu.appendChild(option);
        });

        document.body.appendChild(menu);
        const bounds = image.getBoundingClientRect();
        menu.style.left = `${bounds.left + window.scrollX}px`;
        menu.style.top = `${bounds.bottom + window.scrollY + 6}px`;
        menu.style.width = `${Math.max(bounds.width, 280)}px`;

        const close = (closeEvent: MouseEvent) =>
        {
            if (!menu.contains(closeEvent.target as Node) && closeEvent.target !== image)
            {
                menu.remove();
                document.removeEventListener('mousedown', close);
            }
        };
        setTimeout(() => document.addEventListener('mousedown', close));
    });
}

async function initializeImportedItems()
{
    const items = await importedItemsPromise;
    console.log('[imported-items] initializing', {
        spans: document.querySelectorAll('.mold>.name').length,
        items: items.length
    });
    document.querySelectorAll<HTMLElement>('.mold>.name').forEach(input =>
    {
        const type = input.closest('.info') ? 'mold' : 'accessory';
        console.log('[imported-items] attach picker', type, input);
        setupImportedPicker(input, type, items);
    });
}

function setupImportedPicker(input: HTMLElement, type: ImportedItem['type'], loadedItems?: ImportedItem[])
{
    let menu: HTMLDivElement | undefined;
    let highlightedIndex = -1;

    const close = () =>
    {
        menu?.remove();
        menu = undefined;
        highlightedIndex = -1;
    };

    const render = async () =>
    {
        const allItems = loadedItems || await importedItemsPromise;
        const items = allItems
            .filter(item => item.type === type && item.name.toLocaleLowerCase().includes(input.innerText.trim().toLocaleLowerCase()))
            .slice(0, 8);

        console.log('[imported-items] render', {
            type,
            value: input.innerText,
            matches: items.length
        });

        close();
        if (!items.length)
            return;

        menu = document.createElement('div');
        menu.className = 'imported-item-menu';
        menu.setAttribute('role', 'listbox');
        items.forEach((item, index) =>
        {
            const option = document.createElement('button');
            option.type = 'button';
            option.className = 'imported-item-option';
            option.setAttribute('role', 'option');
            const image = document.createElement('img');
            image.src = item.picture;
            image.alt = '';
            const label = document.createElement('span');
            label.innerText = item.name;
            option.append(image, label);
            option.addEventListener('mousedown', event =>
            {
                event.preventDefault();
                applyImportedItem(input.closest('.mold')!, item);
                close();
                saveLocally();
            });
            option.addEventListener('mouseenter', () => highlightedIndex = index);
            menu!.appendChild(option);
        });
        document.body.appendChild(menu);
        const bounds = input.getBoundingClientRect();
        menu.style.left = `${bounds.left + window.scrollX}px`;
        menu.style.top = `${bounds.bottom + window.scrollY + 6}px`;
        menu.style.width = `${Math.max(bounds.width, 280)}px`;
    };

    input.addEventListener('input', render);
    input.addEventListener('focus', render);
    input.addEventListener('blur', () => setTimeout(close, 150));
    input.addEventListener('keydown', event =>
    {
        if (!menu)
            return;

        const options = Array.from(menu.querySelectorAll<HTMLButtonElement>('.imported-item-option'));
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp')
        {
            event.preventDefault();
            highlightedIndex = (highlightedIndex + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length;
            options.forEach((option, index) => option.classList.toggle('highlighted', index === highlightedIndex));
        }
        else if (event.key === 'Enter' && highlightedIndex >= 0)
        {
            event.preventDefault();
            options[highlightedIndex].dispatchEvent(new MouseEvent('mousedown'));
        }
        else if (event.key === 'Escape')
            close();
    });
}

initializeImportedItems();

function addPrepStep(focus: boolean)
{
    const li = document.createElement('li');

    li.contentEditable =
        true as unknown as string;

    document.querySelector('.steps ol')!.appendChild(li);

    dynamic(li);

    if (focus)
        li.focus();

    li.addEventListener('blur', saveLocally);

    return li;
}

globalThis.addPrepStep = addPrepStep;

function addtoppings(focus: boolean)
{
    const li = document.createElement('li');

    const quantity = document.createElement('span');
    const unit = document.createElement('span');
    const topping = document.createElement('span');

    quantity.classList.add('quantity');
    unit.classList.add('unit');
    topping.classList.add('topping');
    quantity.contentEditable = true as unknown as string;
    unit.contentEditable = true as unknown as string;
    topping.contentEditable = true as unknown as string;
    li.appendChild(quantity);
    li.appendChild(unit);
    li.appendChild(topping);
    // li.contentEditable = true;
    document.querySelector('.toppings ul')!.appendChild(li);
    dynamic(quantity, { Enter(ev) { unit.focus(); ev.preventDefault(); return false } })
    dynamic(unit, { Enter(ev) { topping.focus(); ev.preventDefault(); return false } })
    dynamic(topping, { Enter(ev) { topping.blur(); setTimeout(() => addtoppings(true)); ev.preventDefault(); return false } });
    if (focus)
        quantity.focus();

    quantity.addEventListener('blur', saveLocally);
    unit.addEventListener('blur', saveLocally);
    topping.addEventListener('blur', saveLocally);

    return li;
}

globalThis.addtoppings = addtoppings;

function dynamic(self: HTMLElement, keys?: Record<string, (ev: KeyboardEvent & { target: HTMLElement }) => void>)
{
    keys = Object.assign({}, keys);

    self.addEventListener('keydown', function (ev)
    {
        if (
            self.innerText === '' &&
            (
                ev.key == 'Delete' ||
                ev.key == 'Backspace' ||
                ev.key == 'Escape'
            )
        )
        {
            self.blur();
        }
        else if (ev.key in keys)
            keys[ev.key](ev as any);
    });

    self.addEventListener('blur', function ()
    {
        let li: HTMLElement | null = self;

        while (li && li.tagName !== 'LI')
            li = li.parentElement;

        if (li && Array.from(li.querySelectorAll<HTMLInputElement>('input')).every(input => input.value == '') && li.textContent == '')
        {
            li.remove();
            saveLocally();
        }
    });
}