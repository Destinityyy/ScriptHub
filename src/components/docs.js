export function renderDocs(appContainer, navigate) {
  appContainer.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'docs-section animate-fade-in';

  section.innerHTML = `
    <h1 class="page-title">⚙️ API Documentation</h1>
    <p class="page-subtitle">Integrate ScriptHub into your custom script launchers, browsers, or web scrapers. All endpoints return standard JSON responses.</p>

    <div class="docs-container">
      <div class="docs-sidebar glass-panel">
        <h3>Endpoints</h3>
        <ul>
          <li><a href="#get-scripts" class="doc-link active">GET /api/scripts</a></li>
          <li><a href="#get-script-by-id" class="doc-link">GET /api/script/:id</a></li>
          <li><a href="#post-upload" class="doc-link">POST /api/upload</a></li>
        </ul>
      </div>

      <div class="docs-content glass-panel">
        <!-- GET /api/scripts -->
        <div id="get-scripts" class="doc-block">
          <div class="endpoint-header">
            <span class="method-get">GET</span>
            <span class="endpoint-path">/api/scripts</span>
          </div>
          <p class="endpoint-description">Retrieve a list of recent scripts. Supports optional search queries and sorting query parameters.</p>

          <h4>Query Parameters</h4>
          <table class="docs-table">
            <thead>
              <tr>
                <th>Parameter</th>
                <th>Type</th>
                <th>Required</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><code>search</code></td>
                <td>string</td>
                <td>No</td>
                <td>Search keyword (e.g. <code>adopt me</code>)</td>
              </tr>
              <tr>
                <td><code>strict</code></td>
                <td>boolean</td>
                <td>No</td>
                <td>Match exact search input if <code>true</code></td>
              </tr>
              <tr>
                <td><code>page</code></td>
                <td>number</td>
                <td>No</td>
                <td>Pagination page number (default: <code>1</code>)</td>
              </tr>
            </tbody>
          </table>

          <h4>Request Examples</h4>
          <div class="tabs-code-container">
            <div class="code-tabs">
              <button class="code-tab active" data-lang="js">JavaScript</button>
              <button class="code-tab" data-lang="python">Python</button>
              <button class="code-tab" data-lang="lua">Lua</button>
              <button class="code-tab" data-lang="curl">cURL</button>
            </div>
            <div class="code-output">
              <pre class="lang-js"><code>fetch('https://scripthub.com/api/scripts?search=adopt+me')\n  .then(res => res.json())\n  .then(data => console.log(data));</code></pre>
              <pre class="lang-python hidden"><code>import requests\n\nresponse = requests.get('https://scripthub.com/api/scripts', params={'search': 'adopt me'})\ndata = response.json()\nprint(data)</code></pre>
              <pre class="lang-lua hidden"><code>local HttpService = game:GetService("HttpService")\nlocal response = game:HttpGet("https://scripthub.com/api/scripts?search=adopt+me")\nlocal data = HttpService:JSONDecode(response)\nprint(data)</code></pre>
              <pre class="lang-curl hidden"><code>curl -X GET "https://scripthub.com/api/scripts?search=adopt+me"</code></pre>
            </div>
          </div>
        </div>

        <hr class="docs-divider" />

        <!-- GET /api/script/:id -->
        <div id="get-script-by-id" class="doc-block">
          <div class="endpoint-header">
            <span class="method-get">GET</span>
            <span class="endpoint-path">/api/script/:id</span>
          </div>
          <p class="endpoint-description">Retrieve details for a single script by its unique ID, including views, likes, dislikes, and public comments.</p>

          <h4>Path Parameters</h4>
          <table class="docs-table">
            <thead>
              <tr>
                <th>Parameter</th>
                <th>Type</th>
                <th>Required</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><code>id</code></td>
                <td>string</td>
                <td>Yes</td>
                <td>Unique ID of the script (e.g. <code>canhub-v2</code>)</td>
              </tr>
            </tbody>
          </table>

          <h4>Request Examples</h4>
          <div class="tabs-code-container">
            <div class="code-tabs">
              <button class="code-tab active" data-lang="js">JavaScript</button>
              <button class="code-tab" data-lang="python">Python</button>
              <button class="code-tab" data-lang="lua">Lua</button>
              <button class="code-tab" data-lang="curl">cURL</button>
            </div>
            <div class="code-output">
              <pre class="lang-js"><code>fetch('https://scripthub.com/api/script/canhub-v2')\n  .then(res => res.json())\n  .then(data => console.log(data));</code></pre>
              <pre class="lang-python hidden"><code>import requests\n\nresponse = requests.get('https://scripthub.com/api/script/canhub-v2')\ndata = response.json()\nprint(data)</code></pre>
              <pre class="lang-lua hidden"><code>local HttpService = game:GetService("HttpService")\nlocal response = game:HttpGet("https://scripthub.com/api/script/canhub-v2")\nlocal data = HttpService:JSONDecode(response)\nprint(data.code) -- Get raw Lua code to run!</code></pre>
              <pre class="lang-curl hidden"><code>curl -X GET "https://scripthub.com/api/script/canhub-v2"</code></pre>
            </div>
          </div>
        </div>

        <hr class="docs-divider" />

        <!-- POST /api/upload -->
        <div id="post-upload" class="doc-block">
          <div class="endpoint-header">
            <span class="method-post">POST</span>
            <span class="endpoint-path">/api/upload</span>
          </div>
          <p class="endpoint-description">Publish a new script to ScriptHub. Requires an authorization API key which you can copy from your Account tab.</p>

          <h4>Request Headers</h4>
          <table class="docs-table">
            <thead>
              <tr>
                <th>Header</th>
                <th>Type</th>
                <th>Required</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><code>Authorization</code></td>
                <td>string</td>
                <td>Yes</td>
                <td>Your API Key (e.g. <code>Bearer sb_key_xxx</code>)</td>
              </tr>
              <tr>
                <td><code>Content-Type</code></td>
                <td>string</td>
                <td>Yes</td>
                <td>Must be <code>application/json</code></td>
              </tr>
            </tbody>
          </table>

          <h4>Request Body (JSON)</h4>
          <table class="docs-table">
            <thead>
              <tr>
                <th>Field</th>
                <th>Type</th>
                <th>Required</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><code>title</code></td>
                <td>string</td>
                <td>Yes</td>
                <td>Script title</td>
              </tr>
              <tr>
                <td><code>description</code></td>
                <td>string</td>
                <td>Yes</td>
                <td>Detailed description</td>
              </tr>
              <tr>
                <td><code>code</code></td>
                <td>string</td>
                <td>Yes</td>
                <td>Lua code or loading command</td>
              </tr>
              <tr>
                <td><code>keySystem</code></td>
                <td>boolean</td>
                <td>No</td>
                <td>Whether script has key (default: <code>false</code>)</td>
              </tr>
              <tr>
                <td><code>keyLink</code></td>
                <td>string</td>
                <td>No</td>
                <td>Link to bypass/get key</td>
              </tr>
              <tr>
                <td><code>scriptType</code></td>
                <td>string</td>
                <td>No</td>
                <td><code>Universal</code> or <code>Specific</code></td>
              </tr>
              <tr>
                <td><code>gameName</code></td>
                <td>string</td>
                <td>No</td>
                <td>Required if <code>scriptType</code> is <code>Specific</code></td>
              </tr>
            </tbody>
          </table>

          <h4>Request Examples</h4>
          <div class="tabs-code-container">
            <div class="code-tabs">
              <button class="code-tab active" data-lang="js">JavaScript</button>
              <button class="code-tab" data-lang="python">Python</button>
              <button class="code-tab" data-lang="curl">cURL</button>
            </div>
            <div class="code-output">
              <pre class="lang-js"><code>fetch('https://scripthub.com/api/upload', {\n  method: 'POST',\n  headers: {\n    'Authorization': 'Bearer YOUR_API_KEY',\n    'Content-Type': 'application/json'\n  },\n  body: JSON.stringify({\n    title: 'My Custom Script',\n    description: 'This is my script description.',\n    code: 'print(\"Hello world\")',\n    keySystem: false,\n    scriptType: 'Universal'\n  })\n})\n.then(res => res.json())\n.then(data => console.log(data));</code></pre>
              <pre class="lang-python hidden"><code>import requests\nimport json\n\nheaders = {\n    'Authorization': 'Bearer YOUR_API_KEY',\n    'Content-Type': 'application/json'\n}\npayload = {\n    'title': 'My Custom Script',\n    'description': 'This is my script description.',\n    'code': 'print(\"Hello world\")',\n    'keySystem': False,\n    'scriptType': 'Universal'\n}\n\nresponse = requests.post('https://scripthub.com/api/upload', headers=headers, data=json.dumps(payload))\nprint(response.json())</code></pre>
              <pre class="lang-curl hidden"><code>curl -X POST "https://scripthub.com/api/upload" \\\n  -H "Authorization: Bearer YOUR_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"title":"My Custom Script","description":"test","code":"print(1)","keySystem":false}'</code></pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  appContainer.appendChild(section);

  // Tab switching in code blocks logic
  const tabs = section.querySelectorAll('.code-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', (e) => {
      const parentBlock = e.target.closest('.tabs-code-container');
      const siblings = parentBlock.querySelectorAll('.code-tab');
      const outputs = parentBlock.querySelectorAll('.code-output pre');
      const lang = e.target.getAttribute('data-lang');

      // Update active tabs
      siblings.forEach(s => s.classList.remove('active'));
      e.target.classList.add('active');

      // Show matching code block
      outputs.forEach(out => {
        if (out.className.includes(`lang-${lang}`)) {
          out.classList.remove('hidden');
        } else {
          out.classList.add('hidden');
        }
      });
    });
  });

  // Sidebar anchor links activation
  const links = section.querySelectorAll('.doc-link');
  links.forEach(link => {
    link.addEventListener('click', (e) => {
      links.forEach(l => l.classList.remove('active'));
      e.target.classList.add('active');
    });
  });
}
