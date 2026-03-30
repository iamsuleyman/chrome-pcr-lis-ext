# Chrome Extension: PCR XML → LIS LIS Form Filler

## Обзор

Chrome extension (Manifest V3) для лаборатории Genex Medical Systems.
Загружает XML-выгрузку с ПЦР-анализатора, парсит результаты по пациентам,
и автоматически заполняет форму ввода результатов в LIS LIS.

---

## Формат входного XML

Файл экспортируется из ПО ПЦР-анализатора (Rotor-Gene / ДТ-прайм и т.д.).
Кодировка: **windows-1251**. Это критически важно — парсер должен корректно обрабатывать кириллицу.

### Структура XML

```xml
<?xml version="1.0" encoding="windows-1251" standalone="yes"?>
<package>
  <RealTime_PCR ProtocolPath="C:\...\Протокол_0_27_03_16_44.r48"/>
  <data>
    <plate id="0">
      <!-- Каждый cell — это лунка планшета с результатами одного пациента -->
      <cell x="1" y="1" name="Ravshanova_Vazira" state="complete">
        <test id="Фемофлор 16\ОБМ" value="8.300">
          <result name="absolute" value="8.300"/>
        </test>
      </cell>
      <cell x="2" y="1" name="Ravshanova_Vazira" state="complete">
        <test id="Фемофлор 16\Lactobacillus_spp." value="7.800">
          <result name="absolute" value="7.800"/>
          <result name="relative" value="-0.5"/>
          <result name="percent" value="(27-36%)"/>
        </test>
        <test id="Фемофлор 16\ВК" value="3.800">
          <result name="absolute" value="3.800"/>
        </test>
      </cell>
      <!-- ... больше cells для этого пациента и для других пациентов -->
    </plate>
  </data>
</package>
```

### Ключевые особенности парсинга

1. **Один пациент = несколько `<cell>` элементов** — группируются по атрибуту `name`
2. **Один cell может содержать несколько `<test>` элементов**
3. **Test id** имеет формат `"Протокол\ИмяТеста"` (разделитель `\`)
   - Протокол: "Фемофлор 16", "HPV_квант-21" и т.д.
   - ИмяТеста: "Lactobacillus_spp.", "HPV 16", "ОБМ", "КВМ", "Маркер", "ВК" и т.д.
4. **Служебные тесты** (не отображаются в LIS): "ВК" (внутренний контроль), "Маркер", "КВМ" (контроль взятия материала) — помечаются тегом, но выводятся отдельно
5. **Value** — основное значение теста (может быть "0", "8.300", " 4.5" с пробелом)
6. **Results** — дополнительные данные:
   - `absolute` — абсолютное значение (lg КОЕ/мл)
   - `relative` — относительное значение (lg разность с ОБМ)
   - `percent` — процент от ОБМ, строка вида "(27-36%)"
   - `qualitative` — качественный результат (для HPV)

---

## Целевая форма: LIS LIS

LIS — React SPA. Форма ввода результатов — список тестов, каждый в виде строки `<tbody> > <tr>`.

### Реальная HTML-структура одной строки теста

```
tbody.border-0
  └── tr.bg-white.align-items-center.border-left.border-right
      └── td[colspan="5"]
          └── div.row
              ├── div.col-md-5                          ← НАЗВАНИЕ ТЕСТА
              │   └── div > div                         ← текст: "Гонококк (Neisseria gonorrhoeae)"
              │
              ├── div.col-md-7                          ← КОНТРОЛЫ
              │   └── div.d-flex
              │       ├── button#start-speech-to-text   ← игнорируем
              │       ├── div.width-250_FsYjx           ← REACT SELECT (dropdown)
              │       │   └── div.css-2b097c-container
              │       │       └── div.css-1rmz1pa-control
              │       │           ├── div.css-16zr0of-singleValue  ← текущее значение: "Обнаружено"
              │       │           └── input#edit_report_multi_{N}  ← скрытый input React Select
              │       └── input[type="checkbox"]        ← highlight, игнорируем
              │
              └── div.col-md-12                         ← TEXTAREA
                  └── textarea#edit-report-text-area-{N}  ← сюда вводим значение
```

### Ключевые селекторы

| Элемент | Селектор |
|---|---|
| Все строки тестов | `tbody.border-0 > tr` |
| Название теста | `tr .col-md-5 > div > div:first-child` |
| Textarea (ввод значения) | `textarea[id^="edit-report-text-area-"]` |
| React Select контейнер | `tr .css-2b097c-container` |
| React Select текущее значение | `tr .css-16zr0of-singleValue` |
| React Select hidden input | `input[id^="edit_report_multi_"]` |

### ⚠️ КРИТИЧЕСКИ ВАЖНО: Dropdown — это React Select, НЕ нативный `<select>`

LIS использует библиотеку **react-select**. Нельзя просто установить `.value`.
Нужно программно эмулировать пользовательское взаимодействие:

1. Кликнуть по контейнеру `.css-1rmz1pa-control` чтобы открыть dropdown
2. Дождаться появления меню `.css-26l3qy-menu` (или аналогичный класс)
3. Найти нужный option по тексту в `.css-1n7v3ny-option` элементах
4. Кликнуть по нужному option
5. Dropdown закроется автоматически, значение обновится

Альтернативный подход — диспатчить события через hidden input:
```javascript
// Находим React Select input
const rsInput = row.querySelector('input[id^="edit_report_multi_"]');
// Фокусируемся
rsInput.focus();
// Вводим текст для фильтрации ("Обнаружено")
// Нажимаем Enter для выбора
```

---

## Архитектура

```
popup/                — UI: загрузка XML, выбор пациента, кнопка "Fill"
background/           — Service Worker: координация
content/              — Инжектируется в LIS: сканирует тесты, заполняет поля
lib/                  — Парсер XML, утилиты матчинга
mapping/              — Страница настройки маппинга имён тестов
```

---

## Структура проекта

```
pcr-form-filler/
├── manifest.json
├── popup/
│   ├── popup.html
│   ├── popup.js
│   └── popup.css
├── mapping/
│   ├── mapping.html
│   ├── mapping.js
│   └── mapping.css
├── background/
│   └── background.js
├── content/
│   └── content.js
├── lib/
│   ├── xml-parser.js        # Парсинг XML с ПЦР-анализатора
│   └── test-matcher.js      # Матчинг имён тестов XML ↔ LIS
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md
```

---

## Детальная спецификация

### 1. manifest.json

```json
{
  "manifest_version": 3,
  "name": "PCR → LIS Form Filler",
  "version": "1.0.0",
  "description": "Fill LIS LIS forms from PCR analyzer XML exports",
  "permissions": ["activeTab", "storage", "scripting"],
  "action": {
    "default_popup": "popup/popup.html",
    "default_icon": {
      "16": "icons/icon16.png",
      "48": "icons/icon48.png",
      "128": "icons/icon128.png"
    }
  },
  "background": {
    "service_worker": "background/background.js"
  },
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  }
}
```

Content script инжектится программно через `chrome.scripting.executeScript()`.

---

### 2. XML Parser (lib/xml-parser.js)

**Функция `parsePcrXml(xmlString)` → структурированные данные:**

```javascript
// Вход: строка XML (уже декодированная из windows-1251)
// Выход:
{
  protocolPath: "C:\\Users\\...\\Протокол_0_27_03_16_44.r48",
  patients: [
    {
      name: "Ravshanova_Vazira",
      displayName: "Ravshanova Vazira",   // заменяем _ на пробел
      protocol: "Фемофлор 16",            // извлекается из test id
      tests: [
        {
          id: "Фемофлор 16\\ОБМ",
          shortName: "ОБМ",               // часть после \
          value: "8.300",
          isService: true,                 // ОБМ, ВК, КВМ, Маркер
          results: {
            absolute: "8.300",
            relative: null,
            percent: null,
            qualitative: null
          }
        },
        {
          id: "Фемофлор 16\\Lactobacillus_spp.",
          shortName: "Lactobacillus_spp.",
          value: "7.800",
          isService: false,
          results: {
            absolute: "7.800",
            relative: "-0.5",
            percent: "(27-36%)",
            qualitative: null
          }
        }
        // ... остальные тесты
      ]
    },
    {
      name: "Klicheva_Surayyo",
      displayName: "Klicheva Surayyo",
      protocol: "HPV_квант-21",
      tests: [ /* ... */ ]
    }
    // ... остальные пациенты
  ]
}
```

**Логика парсинга:**

1. Прочитать XML как ArrayBuffer, декодировать через `TextDecoder('windows-1251')`
2. Распарсить через `DOMParser`
3. Найти все `<cell>` элементы
4. Сгруппировать по `cell.name` — это пациенты
5. Для каждого пациента собрать все `<test>` из всех его cells
6. Из первого `test.id` извлечь протокол (часть до `\`)
7. Дедупликация: если тест с тем же shortName встречается в нескольких cells, брать первый (или last, если значения отличаются)
8. Пометить служебные тесты: shortName ∈ {"ОБМ", "ВК", "КВМ", "Маркер"}
9. Trim пробелы в value (XML содержит " 4.5" с ведущим пробелом)

**Обработка кодировки windows-1251:**

```javascript
async function readFileAsWindows1251(file) {
  const buffer = await file.arrayBuffer();
  const decoder = new TextDecoder('windows-1251');
  return decoder.decode(buffer);
}
```

---

### 3. Test Matcher (lib/test-matcher.js)

Матчинг имён тестов между XML и LIS. Это ядро расширения.

**Проблема:** В XML тест называется `Lactobacillus_spp.`, а в LIS может быть
`Lactobacillus spp.` или `Лактобактерии (Lactobacillus spp.)` или даже просто `Лактобактерии`.

**Стратегия матчинга (по приоритету):**

1. **Точное совпадение** — shortName из XML === текст теста в LIS
2. **Нормализованное совпадение** — убираем `_`, `.`, приводим к lowercase,
   сравниваем. `lactobacillus_spp.` → `lactobacillusspp` === `lactobacillus spp` → `lactobacillusspp`
3. **Частичное совпадение (contains)** — текст теста в LIS содержит shortName (или наоборот).
   Пример: LIS "Лактобактерии (Lactobacillus spp.)" содержит "Lactobacillus_spp."
4. **Маппинг-таблица** — пользовательские alias'ы, сохранённые вручную.
   Пример: `"Lactobacillus_spp." → "Лактобактерии (Lactobacillus spp.)"`

**Функция `matchTests(xmlTests, LISTestNames)` → массив пар:**

```javascript
// Вход:
//   xmlTests: [{ shortName: "Lactobacillus_spp.", value: "7.800", ... }]
//   LISTestNames: ["Хламидия трахоматис (Ch. trachomatis)", "Лактобактерии (Lactobacillus spp.)", ...]
//
// Выход:
[
  {
    xmlTest: { shortName: "Lactobacillus_spp.", value: "7.800", ... },
    LISName: "Лактобактерии (Lactobacillus spp.)",
    matchType: "contains",    // "exact" | "normalized" | "contains" | "alias" | null
    confidence: 0.9
  },
  {
    xmlTest: { shortName: "HPV 16", value: "0", ... },
    LISName: null,         // не найден на странице
    matchType: null,
    confidence: 0
  }
]
```

**Нормализация имён:**

```javascript
function normalizeTestName(name) {
  return name
    .replace(/_/g, ' ')       // подчёркивания → пробелы
    .replace(/\./g, '')       // убираем точки
    .replace(/\s+/g, ' ')     // множественные пробелы
    .trim()
    .toLowerCase();
}
```

---

### 4. Popup (popup/popup.html + popup.js)

**Размер:** 420px ширина, до 550px высота.

**UI — 3 состояния:**

#### Состояние 1: Начальное (нет файла)
- Заголовок "PCR → LIS"
- Область drag & drop + кнопка "Choose XML file"
- Accept: `.xml`
- Текст: "Upload XML export from PCR analyzer"

#### Состояние 2: Файл загружен (выбор пациента)
- Имя файла + кнопка "✕" для сброса
- Протокол (например "Фемофлор 16")
- Список пациентов — карточки:
  ```
  ┌──────────────────────────────────┐
  │ Ravshanova Vazira                │
  │ Фемофлор 16 · 18 tests          │
  │                        [Select]  │
  └──────────────────────────────────┘
  ```
- Клик на "Select" → переход к Состоянию 3

#### Состояние 3: Пациент выбран (готов к заполнению)
- Имя пациента + кнопка "← Back"
- Список тестов этого пациента (компактно):
  ```
  ОБМ                    8.300  🔧
  Lactobacillus_spp.     7.800
  Enterobacteriaceae     6.100
  Streptococcus_spp.     1.300
  ...
  ```
  - 🔧 иконка = служебный тест (ОБМ, ВК, КВМ, Маркер)
  - Служебные тесты показываются серым цветом
- Кнопка **"Fill Form"** — основное действие
- Кнопка "Mapping Settings" — мелкий текст внизу
- Статус после заполнения: "✓ Filled 12/15 tests · 3 not found on page"

**Логика popup.js:**

```
1. Пользователь загружает XML файл
2. readFileAsWindows1251(file) → xmlString
3. parsePcrXml(xmlString) → { patients: [...] }
4. Сохраняем в chrome.storage.local: { parsedData, selectedPatient: null }
5. Отображаем список пациентов
6. Пользователь выбирает пациента → selectedPatient = index
7. При клике "Fill Form":
   a. chrome.tabs.query({ active: true, currentWindow: true }) → tab
   b. chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content/content.js']
      })
   c. Небольшая задержка (100ms) для загрузки скрипта
   d. chrome.tabs.sendMessage(tab.id, {
        action: "fillForm",
        tests: selectedPatient.tests,
        aliases: savedAliases
      })
   e. Получаем ответ с результатами → обновляем статус
```

---

### 5. Content Script (content/content.js)

Инжектируется в страницу LIS. Сканирует DOM, находит тесты, заполняет поля.

**Алгоритм работы:**

```javascript
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "fillForm") {
    const { tests, aliases } = message;
    // Async — нужно вернуть true и вызвать sendResponse позже
    fillLISForm(tests, aliases).then(result => {
      sendResponse(result);
    });
    return true; // keep message channel open for async response
  }
  if (message.action === "scanPage") {
    const rows = scanLISTestRows();
    sendResponse(rows.map(r => r.name));
    return true;
  }
});

async function fillLISForm(xmlTests, aliases) {
  const results = { filled: 0, notFound: [], errors: [] };

  // 1. Сканируем страницу LIS — находим все строки с тестами
  const testRows = scanLISTestRows();
  // testRows = [{ name: "Хламидия трахоматис (Ch. trachomatis)", textarea: <element>, select: <element> }, ...]

  // 2. Матчим XML тесты с найденными строками
  for (const xmlTest of xmlTests) {
    if (xmlTest.isService) continue; // пропускаем ОБМ, ВК, КВМ, Маркер

    const match = findMatchingRow(xmlTest, testRows, aliases);

    if (!match) {
      results.notFound.push(xmlTest.shortName);
      continue;
    }

    try {
      // 3. Заполняем textarea
      fillTextarea(match.textarea, xmlTest.value);

      // 4. Заполняем React Select dropdown (Обнаружено / Не обнаружено)
      if (match.reactSelect) {
        await fillReactSelect(match.reactSelect, xmlTest.value);
      }

      results.filled++;
    } catch (e) {
      results.errors.push(`${xmlTest.shortName}: ${e.message}`);
    }
  }

  return results;
}
```

**Функция `scanLISTestRows()`:**

Сканирует DOM страницы LIS. Селекторы основаны на реальной разметке.

```javascript
function scanLISTestRows() {
  const rows = [];

  // Находим все строки тестов
  const testTrs = document.querySelectorAll('tbody.border-0 > tr');

  for (const tr of testTrs) {
    // Извлекаем имя теста
    const testNameEl = tr.querySelector('.col-md-5 > div > div:first-child');
    const testName = testNameEl?.textContent?.trim();
    if (!testName) continue;

    // Находим textarea для ввода значения
    const textarea = tr.querySelector('textarea[id^="edit-report-text-area-"]');
    if (!textarea) continue;

    // Находим React Select контейнер
    const reactSelectContainer = tr.querySelector('.css-2b097c-container');

    // Находим React Select hidden input (для программного ввода)
    const reactSelectInput = tr.querySelector('input[id^="edit_report_multi_"]');

    // Находим div с текущим выбранным значением dropdown
    const reactSelectValue = tr.querySelector('.css-16zr0of-singleValue');

    rows.push({
      name: testName,
      textarea,
      reactSelect: reactSelectContainer ? {
        container: reactSelectContainer,
        control: tr.querySelector('.css-1rmz1pa-control'),
        input: reactSelectInput,
        currentValue: reactSelectValue
      } : null,
      tr
    });
  }

  return rows;
}
```

**Функция `fillTextarea(element, value)`:**

```javascript
function fillTextarea(element, value) {
  // Для React/Angular SPA — используем нативный setter
  const nativeTextAreaValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype, 'value'
  ).set;

  nativeTextAreaValueSetter.call(element, value);

  // Диспатчим все нужные события
  element.dispatchEvent(new Event('focus', { bubbles: true }));
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  element.dispatchEvent(new Event('blur', { bubbles: true }));
}
```

**Функция `fillReactSelect(reactSelect, testValue)`:**

React Select НЕ является нативным `<select>`. Нужен другой подход.

```javascript
async function fillReactSelect(reactSelect, testValue) {
  // Определяем целевой текст
  const numValue = parseFloat(testValue);
  const targetText = (isNaN(numValue) || numValue === 0)
    ? "Не обнаружено"
    : "Обнаружено";

  // Проверяем текущее значение — может уже правильное
  const currentText = reactSelect.currentValue?.textContent?.trim();
  if (currentText === targetText) return; // уже выбрано

  // СПОСОБ 1: Через программный ввод в hidden input (предпочтительный)
  const input = reactSelect.input;
  if (input) {
    // Фокусируемся на input
    input.focus();

    // Очищаем и вводим текст для поиска в dropdown
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, 'value'
    ).set;
    nativeInputValueSetter.call(input, targetText);
    input.dispatchEvent(new Event('input', { bubbles: true }));

    // Ждём появления dropdown-меню
    await delay(150);

    // Находим опцию с нужным текстом и кликаем
    const menu = reactSelect.container.querySelector('[class*="-menu"]');
    if (menu) {
      const options = menu.querySelectorAll('[class*="-option"]');
      for (const option of options) {
        if (option.textContent.trim() === targetText) {
          option.click();
          break;
        }
      }
    }
  }

  // СПОСОБ 2 (fallback): Клик по control → ждём menu → клик по option
  if (!input) {
    const control = reactSelect.control;
    if (!control) return;

    // Кликаем чтобы открыть dropdown
    control.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await delay(200);

    // Ищем menu и option
    const menu = reactSelect.container.querySelector('[class*="-menu"]');
    if (menu) {
      const options = menu.querySelectorAll('[class*="-option"]');
      for (const option of options) {
        if (option.textContent.trim() === targetText) {
          option.click();
          break;
        }
      }
    }
  }
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
```

**ВАЖНО:** Из-за async-природы React Select, функция `fillLISForm` тоже должна быть async.
Заполнение dropdown'ов происходит последовательно (один за другим) с задержками,
чтобы React успевал обрабатывать каждое изменение.

---

### 6. Mapping / Aliases (mapping/mapping.html + mapping.js)

Страница для настройки alias'ов — когда имя теста в XML не совпадает с именем в LIS.

**Открывается:** через `chrome.tabs.create({ url: "mapping/mapping.html" })` из popup.

**UI:**
- Заголовок "Test Name Mapping"
- Пояснение: "Configure aliases when XML test names don't match LIS test names"
- Таблица:
  | XML Test Name | LIS Test Name | Status |
  |---|---|---|
  | `Lactobacillus_spp.` | (input) `Лактобактерии (Lactobacillus spp.)` | ✓ Saved |
  | `Gardnerella_vaginalis+...` | (input) | — |
- Кнопка "+ Add Alias"
- Кнопка "Save"
- Кнопка "Export / Import" (JSON)

**Хранение:**

```javascript
// chrome.storage.local ключ: "testAliases"
{
  "Lactobacillus_spp.": "Лактобактерии (Lactobacillus spp.)",
  "сем.Enterobacteriaceae": "Семейство Enterobacteriaceae",
  "Gardnerella_vaginalis+Prevotella_bivia+Porphyromonas_spp.": "Гарднерелла + Превотелла + Порфиромонас"
}
```

**Auto-suggest:** при тестовом сканировании LIS (debug mode), показывать найденные имена тестов как подсказки для ввода alias'ов.

---

### 7. Background Service Worker (background/background.js)

Минимальный координатор:

```javascript
// Слушаем сообщения из popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "openMapping") {
    chrome.tabs.create({ url: "mapping/mapping.html" });
  }
});
```

---

## Пользовательский сценарий

```
РАЗОВАЯ НАСТРОЙКА (1 раз при установке):
1. Техник открывает LIS на странице ввода результатов
2. Открывает popup → загружает любой XML
3. Нажимает "Scan Page (Debug)" → видит список тестов найденных в LIS
4. Если автоматический матчинг не работает для каких-то тестов:
   → открывает Mapping Settings → добавляет alias'ы
   → сохраняет

ЕЖЕДНЕВНАЯ РАБОТА:
1. Техник экспортирует XML с ПЦР-анализатора на USB/сеть
2. Открывает LIS → навигирует к нужному пациенту → открывает форму результатов
3. Кликает на иконку расширения
4. Загружает XML файл
5. Видит список пациентов из файла, выбирает нужного
6. Нажимает "Fill Form"
7. Поля заполняются автоматически
8. Техник проверяет результаты визуально, нажимает Save в LIS
9. Переходит к следующему пациенту в LIS, выбирает другого пациента в popup
```

---

## Обработка граничных случаев

1. **Несколько протоколов в одном XML** — один пациент может быть и в "Фемофлор 16" и в "HPV_квант-21". Группировать по `name`, показывать протоколы как подзаголовки

2. **Дубликаты тестов** — "ВК" (внутренний контроль) встречается в каждой cell. Дедуплицировать, или оставить все экземпляры, если значения разные

3. **Пустые значения** — value="" или value="0" — заполнять как есть. Пользователь разберётся

4. **Пробелы в value** — XML содержит " 4.5" с ведущим пробелом. Обязательно `trim()`

5. **LIS ещё не загрузился** — content script должен ждать появления textarea на странице (MutationObserver или retry с таймаутом)

6. **Несколько окон LIS** — расширение работает только с активной вкладкой

7. **Служебные тесты: что с ними делать** — ОБМ и КВМ могут быть отдельными полями в LIS. По умолчанию пропускаем, но если найден матч — заполняем. Checkbox "Include service tests" в popup

8. **React Select CSS-классы могут меняться** — классы вида `css-2b097c-container`, `css-1rmz1pa-control` генерируются emotion.js и могут поменяться при обновлении LIS/react-select. Fallback-стратегия: если `.css-2b097c-container` не найден, искать по структуре — `div` с `input[id^="edit_report_multi_"]` внутри, подняться к ближайшему контейнеру. **Рекомендация:** в content script использовать поиск по id `input[id^="edit_report_multi_"]` как primary selector, а CSS-классы как secondary

9. **Последовательное заполнение dropdown'ов** — React Select требует ~150-200ms на открытие/выбор. Заполнять строки последовательно (не параллельно), с await между каждой. Общее время заполнения 15 тестов ≈ 3-4 секунды

---

## Debug Mode

Кнопка "🔍 Scan Page" в popup (состояние 2 и 3):
- Инжектит content script
- Отправляет `{ action: "scanPage" }` — content script вызывает `scanLISTestRows()` без заполнения
- Возвращает массив имён тестов, найденных на странице LIS
- Popup показывает:
  ```
  Found 15 test rows on page:
  ✓ Хламидия трахоматис (Ch. trachomatis) → matched
  ✓ Гонококк (Neisseria gonorrhoeae) → matched
  ✗ Лактобактерии (Lactobacillus spp.) → NO MATCH (add alias?)
  ...
  ```
- Для unmatched тестов — ссылка "Add alias" которая открывает mapping page с предзаполненным LIS-именем

**Также в debug mode:** кнопка "Dump HTML" — сохраняет HTML первой tbody строки
в console.log для отладки селекторов, если CSS-классы react-select изменятся при обновлении LIS.

---

## Технические требования

- **Manifest V3** — строго
- **Никаких внешних зависимостей** — чистый JS, HTML, CSS
- **Кодировка windows-1251** — обязательная поддержка через TextDecoder
- **Все строки trimmed** — пробелы в значениях XML убираются
- **Обработка ошибок** — try/catch везде, внятные сообщения
- **Console logging** — `console.log('[PCR Filler]', ...)` для отладки в DevTools
- **Иконки** — простые SVG/PNG: пробирка или ДНК-спираль со стрелкой

---

## Что НЕ нужно

- Серверная часть
- Авторизация
- Отправка данных куда-либо
- Поддержка других браузеров
- i18n (интерфейс на английском, данные на русском)
- Автоматическое сохранение формы в LIS (только заполнение, Save делает техник)
