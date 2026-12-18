const API_BASE_URL = window.API_BASE_URL || (
    ['localhost', '127.0.0.1'].includes(window.location.hostname)
        ? 'http://localhost:3000/api'
        : ''
);
const ADMIN_SESSION_KEY = '33x28-admin-session';
const statusNames = {
    AVAILABLE: 'พร้อมเล่น',
    OCCUPIED: 'กำลังใช้งาน',
    MAINTENANCE: 'ปิดปรับปรุง'
};
const categories = {
    BURGERS: { label: 'BURGERS', heading: 'เบอร์เกอร์' },
    MAINS: { label: 'MAINS', heading: 'อาหารจานหลัก' },
    SNACKS: { label: 'SNACKS', heading: 'ของทานเล่น' },
    SWEETS: { label: 'SWEETS & BRIOCHE', heading: 'ของหวาน' },
    DRINKS: { label: 'DRINKS', heading: 'เครื่องดื่ม' }
};
const zoneNames = {
    MAIN_HALL_PC: 'Main Hall PC',
    PLAYSTATION_5: 'PlayStation 5',
    POOL_TABLE: 'Pool Table'
};
const $ = (selector, root = document) => root.querySelector(selector);
const apiStatusBanner = $('#api-status-banner');
const apiStatusText = $('#api-status-text');

function showApiStatus(message, state) {
    apiStatusText.textContent = message;
    apiStatusBanner.classList.toggle('is-offline', state === 'offline');
    apiStatusBanner.classList.toggle('is-error', state === 'error');
    apiStatusBanner.classList.toggle('is-success', state === 'success');
    apiStatusBanner.hidden = false;
}

function hideApiStatus() {
    apiStatusBanner.hidden = true;
}

function showMessage(element, message, isError = false) {
    element.textContent = message;
    element.classList.toggle('is-error', isError);
    element.hidden = !message;
}

function apiConfigurationError() {
    if (!API_BASE_URL) return 'ยังไม่ได้กำหนด URL ของ Backend API';
    if (window.location.protocol === 'https:' && !API_BASE_URL.startsWith('https://')) {
        return 'เว็บไซต์ HTTPS ต้องเชื่อมต่อ Backend ผ่าน HTTPS';
    }
    return '';
}

function readSession() {
    try {
        const saved = localStorage.getItem(ADMIN_SESSION_KEY);
        if (!saved) return null;
        const session = JSON.parse(saved);
        if (typeof session?.token === 'string' && session.user?.role === 'ADMIN') {
            return session;
        }
    } catch (error) {
        console.warn('Could not read the saved admin session.', error);
    }

    try {
        localStorage.removeItem(ADMIN_SESSION_KEY);
    } catch (error) {
        console.warn('Could not clear the saved admin session.', error);
    }
    return null;
}

let adminSession = readSession();

class ApiService {
    async request(path, { method = 'GET', body, authenticated = false } = {}) {
        const configurationError = apiConfigurationError();
        if (configurationError) throw new Error(configurationError);

        const headers = {
            Accept: 'application/json',
            'Content-Type': 'application/json'
        };
        if (authenticated) {
            if (!adminSession?.token) {
                throw new Error('กรุณาเข้าสู่ระบบแอดมินก่อน');
            }
            headers.Authorization = `Bearer ${adminSession.token}`;
        }

        const response = await fetch(`${API_BASE_URL}${path}`, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(10000)
        });
        if (response.status === 204) return null;

        let payload = null;
        if (response.headers.get('content-type')?.includes('application/json')) {
            try {
                payload = await response.json();
            } catch {
                throw new Error('เซิร์ฟเวอร์ส่งข้อมูลที่อ่านไม่ได้');
            }
        }

        if (!response.ok) {
            if (response.status === 401 && authenticated) {
                document.dispatchEvent(new Event('club:unauthorized'));
            }
            throw new Error(payload?.error?.message || `คำขอไม่สำเร็จ (${response.status})`);
        }
        return payload;
    }

    async getList(path, authenticated = false) {
        const response = await this.request(path, { authenticated });
        if (!Array.isArray(response?.data)) {
            throw new Error('รูปแบบข้อมูลจากเซิร์ฟเวอร์ไม่ถูกต้อง');
        }
        return response.data;
    }
}

const api = new ApiService();

class PublicPageRenderer {
    constructor() {
        this.seatGrid = $('#seat-grid');
        this.menuGrid = $('.menu-grid');
        this.filterButtons = [...document.querySelectorAll('.filter-button')];
        this.filterResult = $('.filter-result');
        this.activeFilter = 'all';
    }

    render(tables, menuItems) {
        this.renderTables(tables);
        this.renderMenu(menuItems);
        this.applySeatFilter();
    }

    renderTables(tables) {
        const activeTables = tables.filter((table) => table.is_active === true);
        const pcTables = activeTables.filter((table) => table.zone === 'MAIN_HALL_PC');
        const seatCards = document.createDocumentFragment();

        pcTables.forEach((table) => {
            seatCards.append(this.createSeatCard(table));
        });
        this.seatGrid.replaceChildren(seatCards);
        $('#pc-table-count').textContent = `${pcTables.length} PC`;
        $('#seat-live').textContent = 'สถานะจากระบบร้าน';

        const countByStatus = (status) => pcTables.filter((table) => table.status === status).length;
        const summary = $('#seat-summary');
        const icon = $('span', summary);
        summary.replaceChildren(
            icon,
            document.createTextNode(`พร้อมใช้ ${countByStatus('AVAILABLE')} · กำลังใช้งาน ${countByStatus('OCCUPIED')} · ปิดปรับปรุง ${countByStatus('MAINTENANCE')}`)
        );

        for (const zone of ['PLAYSTATION_5', 'POOL_TABLE']) {
            const zoneTables = activeTables.filter((table) => table.zone === zone);
            const statusNode = document.querySelector(`[data-zone-status="${zone}"]`);
            if (!statusNode) continue;

            if (zoneTables.length === 0) {
                statusNode.dataset.status = 'UNAVAILABLE';
                statusNode.textContent = 'ไม่มีข้อมูลเครื่อง';
            } else {
                const table = zoneTables[0];
                statusNode.dataset.status = table.status;
                statusNode.textContent = `${statusNames[table.status] || table.status} · ${table.table_number}`;
            }
        }

        this.updateFilterCounts(pcTables);
    }

    createSeatCard(table) {
        const card = document.createElement('article');
        card.className = 'seat-card';
        card.dataset.id = String(table.id);
        card.dataset.status = table.status;

        const spec = table.spec_summary || '';
        const brand = spec.match(/\b(MSI|ROG|ZOWIE)\b/i)?.[1]?.toUpperCase() || 'PC';
        const refresh = spec.match(/\b(360|300|144)\s*Hz\b/i)?.[1] || '';
        card.dataset.brand = brand;
        card.dataset.refresh = refresh;

        const number = document.createElement('span');
        number.textContent = table.table_number;
        const title = document.createElement('b');
        title.textContent = brand;
        const refreshLabel = document.createElement('small');
        refreshLabel.textContent = refresh ? `${refresh}Hz` : spec || zoneNames[table.zone] || 'Gaming station';
        const status = document.createElement('em');
        status.textContent = statusNames[table.status] || table.status;
        card.append(number, title, refreshLabel, status);
        if (adminSession?.user?.role === 'ADMIN') {
            const control = document.createElement('label');
            control.className = 'seat-admin-control';
            const label = document.createElement('span');
            label.className = 'sr-only';
            label.textContent = `เปลี่ยนสถานะ ${table.table_number}`;
            const select = document.createElement('select');
            ['AVAILABLE', 'OCCUPIED', 'MAINTENANCE'].forEach((value) => {
                const option = document.createElement('option');
                option.value = value;
                option.textContent = statusNames[value];
                option.selected = table.status === value;
                select.append(option);
            });
            select.addEventListener('change', () => {
                void adminController.changeSeatStatus(table.id, select.value, table.status, select);
            });
            control.append(label, select);
            card.append(control);
        }
        return card;
    }

    updateFilterCounts(pcTables) {
        this.filterButtons.forEach((button) => {
            const filter = button.dataset.filter;
            const count = filter === 'all'
                ? pcTables.length
                : pcTables.filter((table) => {
                    const refresh = table.spec_summary?.match(/\b(360|300|144)\s*Hz\b/i)?.[1];
                    return refresh === filter;
                }).length;
            const counter = $('span', button);
            if (counter) {
                counter.textContent = filter === 'all'
                    ? String(count)
                    : `${filter}Hz · ${count}`;
            }
        });
    }

    renderMenu(menuItems) {
        const visibleItems = menuItems.filter((item) => item.is_deleted === false);
        const fragment = document.createDocumentFragment();

        Object.entries(categories).forEach(([category, labels]) => {
            const card = document.createElement('article');
            card.className = 'menu-card';
            const index = document.createElement('span');
            index.className = 'card-index';
            index.textContent = labels.label;
            const heading = document.createElement('h3');
            heading.textContent = labels.heading;
            const list = document.createElement('ul');
            list.className = 'food-list';

            visibleItems
                .filter((item) => item.category === category)
                .forEach((item) => list.append(this.createMenuRow(item)));

            card.append(index, heading, list);
            if (category === 'BURGERS') {
                card.append(this.createComboNote());
            }
            fragment.append(card);
        });

        this.menuGrid.replaceChildren(fragment);
    }

    createMenuRow(item) {
        const row = document.createElement('li');
        if (!item.is_available) row.classList.add('menu-item-unavailable');

        const details = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = item.name;
        if (!item.is_available) {
            const badge = document.createElement('span');
            badge.className = 'menu-unavailable-badge';
            badge.textContent = 'หมดชั่วคราว';
            details.append(badge);
        }
        details.append(title);
        if (item.description) {
            const description = document.createElement('small');
            description.textContent = item.description;
            details.append(description);
        }

        const price = document.createElement('b');
        price.className = 'menu-price';
        price.textContent = item.price !== null
            ? `${new Intl.NumberFormat('th-TH', { maximumFractionDigits: 2 }).format(item.price)}฿`
            : item.price_note || 'สอบถามราคา';
        row.append(details, price);
        return row;
    }

    createComboNote() {
        const note = document.createElement('div');
        note.className = 'combo-note';
        const title = document.createElement('strong');
        title.textContent = 'เพิ่มเป็นคอมโบ +50฿';
        const description = document.createElement('small');
        description.textContent = 'เฟรนช์ฟรายส์ 150 กรัม + เครื่องดื่ม';
        note.append(title, description);
        return note;
    }

    applySeatFilter() {
        const cards = [...this.seatGrid.querySelectorAll('.seat-card')];
        const visibleCards = cards.filter((card) => {
            const visible = this.activeFilter === 'all' || card.dataset.refresh === this.activeFilter;
            card.hidden = !visible;
            return visible;
        });
        this.filterResult.textContent = `แสดง ${visibleCards.length} จาก ${cards.length} เครื่อง`;
    }

    setActiveFilter(filter) {
        this.activeFilter = filter;
        this.filterButtons.forEach((button) => {
            const active = button.dataset.filter === filter;
            button.classList.toggle('is-active', active);
            button.setAttribute('aria-pressed', String(active));
        });
        this.applySeatFilter();
    }
}

const renderer = new PublicPageRenderer();

async function loadPublicData() {
    showApiStatus('กำลังเชื่อมต่อข้อมูลร้าน…', 'loading');
    try {
        const [tables, menuItems] = await Promise.all([
            api.getList('/tables'),
            api.getList('/menus')
        ]);
        renderer.render(tables, menuItems);
        hideApiStatus();
        return true;
    } catch (error) {
        const configurationError = apiConfigurationError();
        showApiStatus(
            `กำลังแสดงข้อมูลออฟไลน์ · ${configurationError || 'เชื่อมต่อ API ไม่สำเร็จ'}`,
            'offline'
        );
        return false;
    }
}

class AdminController {
    constructor() {
        this.trigger = $('#admin-trigger');
        this.loginDialog = $('#admin-login-dialog');
        this.panelDialog = $('#admin-panel-dialog');
        this.loginForm = $('#admin-login-form');
        this.loginMessage = $('#admin-login-message');
        this.panelMessage = $('#admin-panel-message');
        this.tableList = $('#admin-table-list');
        this.menuList = $('#admin-menu-list');
        this.bindEvents();
        this.updateTrigger();
    }

    bindEvents() {
        this.trigger.addEventListener('click', () => {
            if (adminSession?.user?.role === 'ADMIN') {
                void this.openPanel();
            } else {
                showMessage(this.loginMessage, '');
                this.loginDialog.showModal();
            }
        });

        document.querySelectorAll('[data-close-dialog]').forEach((button) => {
            button.addEventListener('click', () => button.closest('dialog').close());
        });

        this.loginForm.addEventListener('submit', (event) => {
            event.preventDefault();
            void this.login();
        });
        $('#admin-logout').addEventListener('click', () => this.logout());
        $('#create-table-form').addEventListener('submit', (event) => {
            void this.createTable(event);
        });
        $('#create-menu-form').addEventListener('submit', (event) => {
            void this.createMenuItem(event);
        });
        document.addEventListener('club:unauthorized', () => this.expireSession());
    }

    updateTrigger() {
        this.trigger.textContent = adminSession?.user?.role === 'ADMIN' ? 'Admin Panel' : 'Admin';
    }

    async login() {
        const submit = $('button[type="submit"]', this.loginForm);
        const formData = new FormData(this.loginForm);
        submit.disabled = true;
        showMessage(this.loginMessage, '');
        try {
            const result = await api.request('/auth/login', {
                method: 'POST',
                authenticated: false,
                body: {
                    username: String(formData.get('username')).trim(),
                    password: String(formData.get('password'))
                }
            });
            if (result?.user?.role !== 'ADMIN') {
                throw new Error('บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ');
            }

            const session = { token: result.access_token, user: result.user };
            try {
                localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
            } catch {
                throw new Error('เบราว์เซอร์ไม่อนุญาตให้บันทึกเซสชัน กรุณาเปิดใช้ localStorage');
            }
            adminSession = session;
            this.updateTrigger();
            this.loginDialog.close();
            this.loginForm.reset();
            await loadPublicData();
            await this.openPanel();
        } catch (error) {
            showMessage(this.loginMessage, error.message || 'เข้าสู่ระบบไม่สำเร็จ', true);
        } finally {
            submit.disabled = false;
        }
    }

    async openPanel() {
        if (!this.panelDialog.open) this.panelDialog.showModal();
        $('#admin-account-label').textContent = adminSession?.user?.display_name || '';
        showMessage(this.panelMessage, '');
        await this.loadAdminData();
    }

    async loadAdminData() {
        try {
            const [tables, menuItems] = await Promise.all([
                api.getList('/admin/tables', true),
                api.getList('/admin/menus', true)
            ]);
            this.renderTables(tables);
            this.renderMenu(menuItems);
            return true;
        } catch (error) {
            showMessage(this.panelMessage, error.message || 'โหลดข้อมูลผู้ดูแลไม่สำเร็จ', true);
            return false;
        }
    }

    renderTables(tables) {
        const fragment = document.createDocumentFragment();
        tables.forEach((table) => {
            const record = document.createElement('article');
            record.className = 'admin-record';
            const heading = document.createElement('div');
            heading.className = 'admin-record-heading';
            const number = document.createElement('strong');
            number.textContent = table.table_number;
            const zone = document.createElement('small');
            zone.textContent = zoneNames[table.zone] || table.zone;
            heading.append(number, zone);
            record.append(heading);

            if (!table.is_active) {
                record.classList.add('is-deleted');
                const inactive = document.createElement('p');
                inactive.className = 'admin-empty';
                inactive.textContent = 'ปิดใช้งานแล้ว';
                record.append(inactive);
                fragment.append(record);
                return;
            }

            const form = document.createElement('form');
            form.className = 'admin-record-form';
            const label = document.createElement('label');
            label.textContent = 'สถานะ';
            const select = document.createElement('select');
            ['AVAILABLE', 'OCCUPIED', 'MAINTENANCE'].forEach((status) => {
                const option = document.createElement('option');
                option.value = status;
                option.textContent = statusNames[status];
                option.selected = table.status === status;
                select.append(option);
            });
            label.append(select);
            const actions = document.createElement('div');
            actions.className = 'admin-record-actions';
            const save = document.createElement('button');
            save.className = 'button button-ghost';
            save.type = 'submit';
            save.textContent = 'บันทึกสถานะ';
            const remove = document.createElement('button');
            remove.className = 'admin-danger-button';
            remove.type = 'button';
            remove.textContent = 'ลบ';
            actions.append(save, remove);
            form.append(label, actions);
            form.addEventListener('submit', (event) => {
                event.preventDefault();
                void this.mutate(
                    () => api.request(`/admin/tables/${table.id}`, {
                        method: 'PATCH',
                        authenticated: true,
                        body: { status: select.value }
                    }),
                    'อัปเดตสถานะเครื่องแล้ว'
                );
            });
            remove.addEventListener('click', () => {
                if (!window.confirm(`ยืนยันลบ ${table.table_number}? โต๊ะที่กำลังใช้งานจะไม่สามารถลบได้`)) return;
                void this.mutate(
                    () => api.request(`/admin/tables/${table.id}`, { method: 'DELETE', authenticated: true }),
                    `ลบ ${table.table_number} แล้ว`
                );
            });
            record.append(form);
            fragment.append(record);
        });
        this.tableList.replaceChildren(fragment);
    }

    renderMenu(menuItems) {
        const fragment = document.createDocumentFragment();
        menuItems.forEach((item) => {
            const record = document.createElement('article');
            record.className = 'admin-record';
            if (item.is_deleted) record.classList.add('is-deleted');

            const details = document.createElement('details');
            const summary = document.createElement('summary');
            summary.textContent = `${item.name} · ${item.is_deleted ? 'ลบแล้ว' : item.is_available ? 'พร้อมขาย' : 'หมดชั่วคราว'}`;
            details.append(summary);
            if (!item.is_deleted) {
                details.append(this.createMenuEditForm(item));
            }
            record.append(details);
            fragment.append(record);
        });
        this.menuList.replaceChildren(fragment);
    }

    createMenuEditForm(item) {
        const form = document.createElement('form');
        form.className = 'admin-record-form';
        const name = this.createInputLabel('ชื่อเมนู', 'text', item.name, 120);
        const categoryLabel = document.createElement('label');
        categoryLabel.textContent = 'หมวดหมู่';
        const category = this.createCategorySelect(item.category);
        categoryLabel.append(category);
        const description = this.createInputLabel('รายละเอียด', 'textarea', item.description || '', 5000);
        const price = this.createInputLabel('ราคา (เว้นว่างเพื่อสอบถาม)', 'number', item.price ?? '', 0);
        price.input.min = '0';
        price.input.step = '0.01';
        const priceNote = this.createInputLabel('หมายเหตุราคา', 'text', item.price_note || '', 100);
        const availability = document.createElement('label');
        availability.className = 'admin-checkbox';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = item.is_available;
        availability.append(checkbox, document.createTextNode('พร้อมจำหน่าย'));

        const actions = document.createElement('div');
        actions.className = 'admin-record-actions';
        const save = document.createElement('button');
        save.className = 'button button-ghost';
        save.type = 'submit';
        save.textContent = 'บันทึกเมนู';
        const remove = document.createElement('button');
        remove.className = 'admin-danger-button';
        remove.type = 'button';
        remove.textContent = 'ลบเมนู';
        actions.append(save, remove);
        form.append(name.label, categoryLabel, description.label, price.label, priceNote.label, availability, actions);
        form.addEventListener('submit', (event) => {
            event.preventDefault();
            void this.mutate(
                () => api.request(`/admin/menus/${item.id}`, {
                    method: 'PATCH',
                    authenticated: true,
                    body: {
                        name: name.input.value.trim(),
                        category: category.value,
                        description: description.input.value.trim() || null,
                        price: price.input.value === '' ? null : Number(price.input.value),
                        price_note: priceNote.input.value.trim() || null,
                        is_available: checkbox.checked
                    }
                }),
                'อัปเดตเมนูแล้ว'
            );
        });
        remove.addEventListener('click', () => {
            if (!window.confirm(`ยืนยันลบเมนู ${item.name}?`)) return;
            void this.mutate(
                () => api.request(`/admin/menus/${item.id}`, { method: 'DELETE', authenticated: true }),
                `ลบเมนู ${item.name} แล้ว`
            );
        });
        return form;
    }

    createInputLabel(text, type, value, maxLength) {
        const label = document.createElement('label');
        label.textContent = text;
        const input = type === 'textarea' ? document.createElement('textarea') : document.createElement('input');
        if (type !== 'textarea') input.type = type;
        input.value = String(value);
        if (maxLength > 0) input.maxLength = maxLength;
        label.append(input);
        return { label, input };
    }

    createCategorySelect(selectedCategory) {
        const select = document.createElement('select');
        Object.entries(categories).forEach(([category, labels]) => {
            const option = document.createElement('option');
            option.value = category;
            option.textContent = labels.heading;
            option.selected = selectedCategory === category;
            select.append(option);
        });
        return select;
    }

    async createTable(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const values = new FormData(form);
        await this.mutate(
            () => api.request('/admin/tables', {
                method: 'POST',
                authenticated: true,
                body: {
                    table_number: String(values.get('table_number')).trim(),
                    zone: values.get('zone'),
                    spec_summary: String(values.get('spec_summary')).trim() || null,
                    hourly_rate: Number(values.get('hourly_rate')),
                    status: values.get('status')
                }
            }),
            'เพิ่มโต๊ะ / เครื่องแล้ว',
            () => form.reset()
        );
    }

    async createMenuItem(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const values = new FormData(form);
        const priceValue = String(values.get('price'));
        await this.mutate(
            () => api.request('/admin/menus', {
                method: 'POST',
                authenticated: true,
                body: {
                    name: String(values.get('name')).trim(),
                    category: values.get('category'),
                    description: String(values.get('description')).trim() || null,
                    price: priceValue === '' ? null : Number(priceValue),
                    price_note: String(values.get('price_note')).trim() || null,
                    is_available: values.has('is_available')
                }
            }),
            'เพิ่มเมนูแล้ว',
            () => form.reset()
        );
    }

    async changeSeatStatus(id, status, previousStatus, select) {
        const saved = await this.mutate(
            () => api.request(`/admin/tables/${id}`, {
                method: 'PATCH',
                authenticated: true,
                body: { status }
            }),
            'อัปเดตสถานะเครื่องแล้ว'
        );
        if (!saved) {
            select.value = previousStatus;
        }
    }

    async mutate(action, successMessage, onSuccess) {
        showMessage(this.panelMessage, '');
        try {
            await action();
            onSuccess?.();
            const publicDataLoaded = await loadPublicData();
            const adminDataLoaded = await this.loadAdminData();
            if (!publicDataLoaded || !adminDataLoaded) {
                showMessage(this.panelMessage, `${successMessage} แต่รีเฟรชข้อมูลไม่ครบ`, true);
                showApiStatus(`${successMessage} แต่รีเฟรชข้อมูลไม่ครบ`, 'error');
            } else {
                showMessage(this.panelMessage, successMessage);
                showApiStatus(successMessage, 'success');
                window.setTimeout(() => {
                    if (apiStatusText.textContent === successMessage) hideApiStatus();
                }, 3000);
            }
            return true;
        } catch (error) {
            showMessage(this.panelMessage, error.message || 'บันทึกข้อมูลไม่สำเร็จ', true);
            showApiStatus(error.message || 'บันทึกข้อมูลไม่สำเร็จ', 'error');
            return false;
        }
    }

    logout() {
        try {
            localStorage.removeItem(ADMIN_SESSION_KEY);
        } catch (error) {
            console.error('Could not clear the saved admin session.', error);
        }
        adminSession = null;
        this.updateTrigger();
        this.panelDialog.close();
        void loadPublicData();
    }

    expireSession() {
        this.logout();
        showMessage(this.loginMessage, 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง', true);
        this.loginDialog.showModal();
    }
}

const navbar = $('.navbar');
const menuToggle = $('.menu-toggle');
const navigation = $('.nav-links');
const publicRenderer = renderer;
const adminController = new AdminController();

function updateNavbar() {
    navbar.classList.toggle('is-scrolled', window.scrollY > 24);
}

function closeMenu() {
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', 'เปิดเมนู');
    navigation.classList.remove('is-open');
}

window.addEventListener('scroll', updateNavbar, { passive: true });
updateNavbar();

menuToggle.addEventListener('click', () => {
    const isOpen = menuToggle.getAttribute('aria-expanded') === 'true';
    menuToggle.setAttribute('aria-expanded', String(!isOpen));
    menuToggle.setAttribute('aria-label', isOpen ? 'เปิดเมนู' : 'ปิดเมนู');
    navigation.classList.toggle('is-open', !isOpen);
});

navigation.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', closeMenu);
});
$('#admin-trigger').addEventListener('click', closeMenu);

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenu();
});

document.querySelectorAll('.filter-button').forEach((button) => {
    button.addEventListener('click', () => publicRenderer.setActiveFilter(button.dataset.filter));
});

void loadPublicData();
