export function renderRules(appContainer, navigate) {
  appContainer.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'rules-section animate-fade-in';

  section.innerHTML = `
    <h1 class="page-title">⚖️ ScriptHub Community Rules & Scripting Guidelines</h1>
    <p class="page-subtitle">Our guidelines for keeping the Roblox scripting community safe and ensuring high-quality script sharing for all Lua script developers.</p>

    <div class="rules-container">
      <div class="rules-card glass-panel warning-border">
        <h2>⚠️ General Notice</h2>
        <p>These rules can and will be changed as time goes on, staff members can always perform actions based on their own judgement and common sense, so users may be punished for things not explicitly listed on this page.</p>
      </div>

      <div class="rules-grid">
        <!-- Rule 1 -->
        <div class="rules-item glass-panel">
          <div class="rule-num">1</div>
          <div class="rule-content">
            <h3>License, Bait & Spam Content</h3>
            <p>Posting any scripts, comments, or reports specifically to flood the website with fake and/or duplicated content is against the rules. Fake, Bait, and Spam content is defined by but not limited to:</p>
            <ul>
              <li>Intentionally posting scripts simply to advertise a game or Discord server.</li>
              <li>Posting scripts that intentionally get you banned, crash your game, or do absolutely nothing.</li>
              <li>Posting scripts that have already been posted onsite, especially if they were not made by you.</li>
              <li>Flooding the uploads, users, and comment sections, especially with empty comments, botted accounts, and basic bloat.</li>
            </ul>
          </div>
        </div>

        <!-- Rule 2 -->
        <div class="rules-item glass-panel">
          <div class="rule-num">2</div>
          <div class="rule-content">
            <h3>Perverted Exploiting & NSFW</h3>
            <p>Posting or uploading any content you would not like your grandmother to see is against the rules. This is defined by but not limited to:</p>
            <ul>
              <li>NSFW scripts, including any suggestive images, messages, sounds, and animations.</li>
              <li>NSFW profile content, including usernames, profile pictures, Discord banners, Discord usernames, and bios.</li>
              <li>Anything else that can be viewed by other users that is not safe for work, 18+, gore, and any other unsettling content.</li>
            </ul>
            <div class="critical-alert">
              <strong>🔴 CRITICAL:</strong> CP/CSAM will result in you being immediately reported to authority figures, a full permanent exile from the community, and zero ability to appeal whatsoever.
            </div>
          </div>
        </div>

        <!-- Rule 3 -->
        <div class="rules-item glass-panel">
          <div class="rule-num">3</div>
          <div class="rule-content">
            <h3>Reposting Content & Stealing Credits</h3>
            <p>Uploading any content not made by you is allowed, but you have to credit the owners, and if it has already been posted onsite, do not post it again.</p>
            <ul>
              <li>Mass uploading scripts that you did not make is not allowed, as it floods the website and does not help creators.</li>
              <li>Claiming credits for a script you did not make is not allowed, and the offending post will be edited, unlisted, or deleted.</li>
              <li>If you own a script hub, please pack all of your scripts into one post instead of uploading the same script 5 times. Use loaders for multiple games.</li>
            </ul>
          </div>
        </div>

        <!-- Rule 4 -->
        <div class="rules-item glass-panel">
          <div class="rule-num">4</div>
          <div class="rule-content">
            <h3>Key System & Key Links</h3>
            <p>Uploading any script with a key system must be mentioned using the Key system toggle and the key link.</p>
            <ul>
              <li>The key link is only for the link to the key system, it is not a place to advertise your Discord server. Only put your server there if that's where the key exists.</li>
              <li>Uploading a script with a key system without toggling the Key system toggle or with a fake key link is not allowed.</li>
              <li>The key system is not allowed to contain any downloads or installers.</li>
              <li>For key systems involving unique data (e.g. per-user HWID), please post the base URL and mention in the description that it cannot be used as-is.</li>
            </ul>
          </div>
        </div>

        <!-- Rule 5 -->
        <div class="rules-item glass-panel">
          <div class="rule-num">5</div>
          <div class="rule-content">
            <h3>Scamming</h3>
            <p>Stealing/Conning money, ingame items, accounts or any other valuable assets from onsite members, or members in any related community, is not allowed. This includes V3rmillion, WeAreDevs, RobloxScripts, etc.</p>
            <ul>
              <li>Selling scripts that are made with open sourced, publicly available code, or code snippets from dumped or deobfuscated scripts.</li>
              <li>Exit scamming, the act of starting a deal with a user, but making them pay you first, and ditching them.</li>
              <li>Reclaiming items a user paid for, via chargebacks, rollbacks, and resetting passwords in any accounts a user paid for without permission.</li>
            </ul>
          </div>
        </div>

        <!-- Rule 6 -->
        <div class="rules-item glass-panel">
          <div class="rule-num">6</div>
          <div class="rule-content">
            <h3>Malicious Content</h3>
            <p>Posting any scripts, or sending any content to onsite users specifically made to try to harm an onsite user is prohibited.</p>
            <ul>
              <li>Scripts that damage a user's computer or similar devices (via hardware, software, firmware, etc.) are banned.</li>
              <li>Scripts that steal ingame items, Robux, limiteds, cookies, account logins, or the user's workspace folder (e.g. KFC scripts that dump workspace to owners).</li>
              <li>Scripts that save personally identifiable information (HWID, IP, Username, UserId) without a clear disclaimer in your post listing what information is logged.</li>
            </ul>
          </div>
        </div>

        <!-- Rule 7 -->
        <div class="rules-item glass-panel">
          <div class="rule-num">7</div>
          <div class="rule-content">
            <h3>Hate Speech, Harassment & Extremism</h3>
            <p>Going out of your way to be rude to members onsite or saying slurs for no reason whatsoever is not permitted.</p>
            <ul>
              <li>Promoting/harassing users for their orientation (race, gender, sexuality, disorders, appearance, etc.) is banned.</li>
              <li>Doxxing (posting personal information of any onsite users) will result in an immediate ban. This includes names, ages, and approximate location.</li>
              <li>Hoarding private information even with no intention to post it publicly (or privately) is not allowed.</li>
              <li>Saying slurs for no reason is not allowed. Swearing is okay, but derogatory terms with no contextual reason are not permitted.</li>
            </ul>
          </div>
        </div>

        <!-- Rule 8 -->
        <div class="rules-item glass-panel">
          <div class="rule-num">8</div>
          <div class="rule-content">
            <h3>Botting & Automation</h3>
            <p>Using bots or external programs to try to harm the website is not permitted.</p>
            <ul>
              <li>Generating fake accounts, programmatically registering, logging in, or changing information (Bio, Discord, username, profile picture, post content) is banned.</li>
              <li>Trying to brute force accounts, or abusing weak APIs is banned, unless you have explicit permission from site developers to report vulnerabilities.</li>
            </ul>
          </div>
        </div>

        <!-- Rule 9 -->
        <div class="rules-item glass-panel">
          <div class="rule-num">9</div>
          <div class="rule-content">
            <h3>Ban Evasion</h3>
            <p>Trying to make alternative accounts to avoid punishments to your account is not permitted, and any accounts made after an initial ban will be banned as well.</p>
          </div>
        </div>
      </div>
    </div>
  `;

  appContainer.appendChild(section);
}
