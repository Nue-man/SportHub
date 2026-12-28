<#macro registrationLayout bodyClass="" displayInfo=false displayMessage=true displayRequiredFields=false>
<!DOCTYPE html>
<html lang="${(locale.currentLanguageTag)!'en'}" class="${properties.kcHtmlClass!}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${msg("loginTitle",(realm.displayName!realm.name))}</title>
  <#if properties.styles?has_content>
    <#list properties.styles?split(' ') as style>
      <link href="${url.resourcesPath}/${style}" rel="stylesheet" />
    </#list>
  </#if>
</head>
<body class="${properties.kcBodyClass!}">
  <div class="sh-shell">
    <!-- Left Obsidian Athletic Brand Panel (matches SportHub Home & Figma screens 02/03) -->
    <aside class="sh-brand-panel" aria-label="SportHub Overview">
      <a class="sh-brand-header" href="http://localhost:5173">
        <span class="sh-logo-mark" aria-hidden="true">SH</span>
        <span class="sh-brand-name">SportHub Academy &amp; Club</span>
      </a>

      <div class="sh-brand-body">
        <h2 class="sh-hero-title">Train across 5 sports with one digital QR pass.</h2>
        <p class="sh-hero-copy">
          Monthly plans only (30 days). Choose Football, Basketball, Swimming, Gym, or Tennis and manage your membership securely with Keycloak.
        </p>

        <ul class="sh-sport-pills" aria-label="Supported sports">
          <li>Football</li>
          <li>Basketball</li>
          <li>Swimming</li>
          <li>Gym</li>
          <li>Tennis</li>
        </ul>

        <div class="sh-mini-plans">
          <div class="sh-mini-plan">
            <span class="sh-mp-name">Basic</span>
            <span class="sh-mp-limit">1 sport</span>
            <span class="sh-mp-price">1,000 ETB</span>
          </div>
          <div class="sh-mini-plan">
            <span class="sh-mp-name">Standard</span>
            <span class="sh-mp-limit">3 sports</span>
            <span class="sh-mp-price">2,000 ETB</span>
          </div>
          <div class="sh-mini-plan">
            <span class="sh-mp-name">Premium</span>
            <span class="sh-mp-limit">All 5 sports</span>
            <span class="sh-mp-price">3,000 ETB</span>
          </div>
        </div>
      </div>

      <p class="sh-brand-footer">
        Secured by Keycloak 26 · OAuth 2.0 + PKCE (S256) · Realm: ${realm.name}
      </p>
    </aside>

    <!-- Right Elevated Light Form Card -->
    <main class="sh-auth-panel">
      <div class="sh-auth-card">
        <div class="sh-auth-badge">
          <span class="sh-dot" aria-hidden="true"></span>
          <span>
            <#if pageId?? && pageId == "login-register">
              Step 1 of 2 · Keycloak Account
            <#else>
              Keycloak Hosted Theme · ${realm.name}
            </#if>
          </span>
        </div>

        <header class="sh-card-header">
          <h1 id="kc-page-title"><#nested "header"></h1>
          <#if displayRequiredFields>
            <p class="sh-card-subtitle">* Required fields</p>
          <#else>
            <p class="sh-card-subtitle">Access your SportHub membership, digital QR pass, or staff portal.</p>
          </#if>
        </header>

        <#if displayMessage && message?has_content && (message.type != 'warning' || !(isAppInitiatedAction!false))>
          <div class="sh-alert sh-alert-${message.type}" role="${(message.type == 'error')?then('alert', 'status')}">
            <span>${kcSanitize(message.summary)?no_esc}</span>
          </div>
        </#if>

        <div class="sh-form-area">
          <#nested "form">
        </div>

        <#if displayInfo>
          <div class="sh-info-area">
            <#nested "info">
          </div>
        </#if>
      </div>
    </main>
  </div>
</body>
</html>
</#macro>
