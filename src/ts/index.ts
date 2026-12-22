/*
 * Copyright (c) 2018-2026 GraphDefined GmbH <achim.friedland@graphdefined.com>
 * This file is part of Chargy MobileApp <https://github.com/OpenChargingCloud/ChargyMobileApp>
 *
 * Licensed under the Affero GPL license, Version 3.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.gnu.org/licenses/agpl.html
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

//import 'core-js';
import ChargyApp                         from './chargyApp';
import { readQRCodeTextFromImageData }  from '@open-charging-cloud/chargy-gui';
import guiPackageJson                    from '@open-charging-cloud/chargy-gui/package.json';
import corePackageJson                   from '@open-charging-cloud/chargy-gui/core/package.json';
import {
    isSupportedLanguage,
    resolveInitialUILanguage,
    SupportedLanguage
}                                      from './i18n';
import {
    browserFileNameFromNameAndType,
    browserFileTypeFromNameOrData,
    normalizeDroppedSVGImageData
}                                      from './browserFiles';
import {
    readClipboardContent,
    readCordovaClipboardContent
}                                      from './clipboard';
import { installUint8ArrayToHexPolyfill } from './compatibility';
import { applicationFiles }            from './applicationIdentity';

import { parseScannedTrustAnchor, renderTrustAnchorPreview, type TrustAnchorPreview } from './trustAnchorPreview';
import { trustAnchorStorageId, type StoredTrustAnchor } from './trustStore';
import { bundledTrustedPublicKeys } from './bundledTrustedPublicKeys';
import { downloadTrustAnchorData, parseTrustAnchorData, validateTrustAnchorData, validateHistoricalReferenceData, type LoadedTrustAnchorData, type StoredTrustAnchorData } from './trustAnchorData';
import { renderTrustAnchorData } from './trustAnchorDataView';
import { allowInsecureTransports, allowPrivateNetworkTransports } from './buildFlags';
const transportAllowances = { insecureTransports: allowInsecureTransports, privateNetworkTransports: allowPrivateNetworkTransports };
installUint8ArrayToHexPolyfill();

declare let cordova: any;
declare const __APP_PACKAGE__: { version: string; dependencies: Record<string, string>; devDependencies: Record<string, string> };
declare const __NPM_PACKAGE_VERSIONS__: Record<string, string>;
declare const __CHARGY_CORE_VERSION__: string;
declare const __CHARGY_CORE_SHA512__: string;

/**
 * Where a back-swipe is, horizontally.
 *
 * The swipe handlers are registered for the mouse and for touch alike, so the
 * position comes either from the event itself or from the touch that ended.
 * A touch event without a changed touch is not a gesture this can measure;
 * answering with 0 keeps the resulting distance below any threshold rather
 * than inventing a swipe.
 */
function swipeClientX(e: MouseEvent | TouchEvent): number {
  return ('changedTouches' in e
              ? e.changedTouches[0]?.clientX
              : e.clientX) ?? 0;
}

export default class App {
    private qrCodeScannerEmbeddedStatement: StoredTrustAnchorData | null = null;
    private qrCodeScannerHistoricalReference = false;
    private qrCodeScannerTrustAnchor: TrustAnchorPreview | null = null;
    private qrCodeScannerPreviewGeneration = 0;
    private qrCodeScannerTrustAnchorData: LoadedTrustAnchorData | null = null;
    private qrCodeScannerTrustAnchorAbort: AbortController | null = null;
    private qrCodeScannerRawContentDiv: HTMLDivElement;
    private qrCodeScannerTrustAnchorDiv: HTMLDivElement;
    private qrCodeScannerTrustAnchorActionsDiv: HTMLDivElement;


    public importantInfo:               HTMLDivElement;
    public startPage:                   HTMLDivElement;
    public chargingSessionsPage:        HTMLDivElement;
    public publicKeyInfoPage:            HTMLDivElement;
    public liveLinkPage:                HTMLDivElement;
    public settingsPage:                HTMLDivElement;
    public measurementInfosPage:        HTMLDivElement;
    public cryptoDetailsPage:           HTMLDivElement;
    public verificationReportPage:      HTMLDivElement;
    public issueTrackerPage:            HTMLDivElement;
    public aboutPage:                   HTMLDivElement;

    // Where the crypto details page leads back to: the measurement infos page
    // for an archived session, the live link page for a live link's value.
    public cryptoDetailsReturnPage:     HTMLDivElement | null = null;

    // Where a verification report leads back to: the sessions it was created
    // from, or the start page for a report opened from a file.
    public verificationReportReturnPage: HTMLDivElement | null = null;

    public map: any;

    private UILanguage:                  SupportedLanguage;
    private languageButton:              HTMLButtonElement;
    private languageMenuDiv:             HTMLDivElement;
    private languageFlagImage:           HTMLImageElement;
    private settingsButton:              HTMLButtonElement;
    private aboutButton:                 HTMLButtonElement;

    private qrScanButton:                 HTMLButtonElement;
    private qrCodeScannerDiv:             HTMLDivElement;
    private qrCodeScannerVideo:           HTMLVideoElement;
    private qrCodeScannerCanvas:          HTMLCanvasElement;
    private qrCodeScannerStatusDiv:       HTMLDivElement;
    private qrCodeScannerErrorDiv:        HTMLDivElement;
    private qrCodeScannerResultDiv:       HTMLDivElement;
    private qrCodeScannerResultText:      HTMLPreElement;
    private qrCodeScannerURLActionsDiv:   HTMLDivElement;
    private qrCodeScannerOpenURLButton:   HTMLButtonElement;
    private qrCodeScannerRescanButton:    HTMLButtonElement;
    private qrCodeScannerCancelButton:    HTMLButtonElement;
    private qrCodeScannerStream:          MediaStream|null = null;
    private qrCodeScannerAnimationFrame:  number|null      = null;
    private qrCodeScannerIsAvailable:     boolean          = false;
    private qrCodeScannerAvailabilityTitle: string         = '';
    private qrCodeScannerIsOpening:       boolean          = false;
    private qrCodeScannerRequestId:       number           = 0;
    private qrCodeScannerIsProcessing:    boolean          = false;
    private qrCodeScannerLastScanTime:    number           = 0;
    private qrCodeScannerScanCount:       number           = 0;
    private qrCodeScannerLastText:        string|null      = null;
    private qrCodeScannerLastURL:         URL|null         = null;

    private readonly qrCodeScannerScanIntervalMs:           number = 125;
    private readonly qrCodeScannerRegularMaxDimension:      number = 1280;
    private readonly qrCodeScannerDetailedMaxDimension:     number = 2048;
    private readonly qrCodeScannerDetailedScanFrequency:    number = 8;


    // Where a back-swipe started, in viewport pixels, or null while none is
    // in progress.
    chargingSessionsPage_MovementStartX:  number | null = null;
    measurementInfosPage_MovementStartX:  number | null = null;
    cryptoDetailsPage_MovementStartX:     number | null = null;

    // When the back button was last acted on, to tell one press from the
    // duplicate that follows it. See handleBackButton().
    private lastBackButtonAt: number = 0;

    _chargyApp: ChargyApp;

    start(): void {
        this.UILanguage = this.getInitialUILanguage();
        document.addEventListener('deviceready', () => { this.onDeviceReady(); },  false);
        document.addEventListener('resume',      () => { this.onDeviceResume(); }, false);
        document.addEventListener('pause',       () => { this.onPause(); },        false);

        if (cordova.getAppVersion != null) {
            cordova.getAppVersion.getVersionNumber((_version: string): void => undefined);
        }

    }

    showPage(page: HTMLDivElement): void {

      this.hideAllPages();

      if (page == this.startPage)
      {

          //document.getElementById("importantInfo").style.display = "none";
          //document.getElementById("MenuBar").style.display       = "none";

          //window.localStorage.removeItem('MenuBar');
          //window.localStorage.removeItem('login');
          //window.localStorage.removeItem('password');
          //window.localStorage.removeItem('name');
          //window.localStorage.removeItem('email');
          //window.localStorage.removeItem('mobilePhone');
          //window.localStorage.removeItem('userProfile');

      }

        // else if (page == this.userProfilePage) {
        //   _userAPI.getUserProfile();
        // }

        page.style.display = 'block';

        if (page === this.chargingSessionsPage || page === this.liveLinkPage)
        {
            // Reuse the same Leaflet map on both document pages. Moving its
            // container preserves the map instance and its zoom/pan state.
            const mapContainer = this.map?.getContainer() as HTMLElement | undefined;
            const mapHost = page.querySelector(page === this.liveLinkPage ? '#liveLinkMap' : '#chargingSessionsMap');
            if (mapContainer !== undefined && mapHost != null && mapContainer.parentElement !== mapHost)
                mapHost.appendChild(mapContainer);
            this.refreshMap();
        }

        // Leaving the live link view stops its background reloading and closes
        // a trust question still open. The crypto details of one of its meter
        // values still belong to that view, so they keep the polling alive.
        if (page !== this.liveLinkPage &&
            page !== this.cryptoDetailsPage)
        {
            this._chargyApp?.onLiveLinkViewLeft();
        }

    }

    refreshMap(fitBounds?: any): void {

        if (this.map == null)
            return;

        window.requestAnimationFrame(() => {
            this.map.invalidateSize();

            if (fitBounds != null)
                this.map.fitBounds(fitBounds,
                                   { padding: [40, 40] });
        });

    }

    hidePage(page: HTMLDivElement): void {
        page.style.display = 'none';
    }

    hideAllPages(): void {

        this.startPage.style.display                  = 'none';
        this.chargingSessionsPage.style.display       = 'none';
        this.publicKeyInfoPage.style.display           = 'none';
        this.liveLinkPage.style.display               = 'none';
        this.settingsPage.style.display               = 'none';
        this.measurementInfosPage.style.display       = 'none';
        this.cryptoDetailsPage.style.display          = 'none';
        this.verificationReportPage.style.display     = 'none';
        this.issueTrackerPage.style.display           = 'none';
        this.aboutPage.style.display                  = 'none';

    }

    private leaveVerificationReport(): void {
        this.showPage(this.verificationReportReturnPage ?? this.startPage);
    }

    private handleBackButton(event: Event): void {
        event.preventDefault();

        // One press, one step back. Cordova 15.1 raises this event twice on
        // current Android versions: once from the key event travelling through
        // the WebView, and once from the OnBackPressedCallback it registers,
        // which synthesises that same key event. Two steps then happen where
        // the user asked for one - and from a charging session that is the
        // start page and then out of the application, which looks like the app
        // simply closing.
        //
        // Nobody presses back twice within a fraction of a second, so a second
        // event that close is the duplicate rather than a second press.
        const now = Date.now();

        if (now - this.lastBackButtonAt < 300)
            return;

        this.lastBackButtonAt = now;

        if (this.qrCodeScannerDiv?.style.display === 'flex' || this.qrCodeScannerDiv?.style.display === 'block') {
            this.closeQRCodeScanner();
            return;
        }

        // Dismissing the trust dialog answers with whatever has been decided
        // so far, exactly like its own back arrow.
        if (this._chargyApp?.isLiveLinkTrustDialogOpen()) {
            this._chargyApp.dismissLiveLinkTrustDialog();
            return;
        }

        if (this.languageMenuDiv?.classList.contains('open')) {
            this.languageMenuDiv.classList.remove('open');
            this.languageButton.setAttribute('aria-expanded', 'false');
            return;
        }

        if (this.cryptoDetailsPage.style.display !== 'none') {
            this.showPage(this.cryptoDetailsReturnPage ?? this.measurementInfosPage);
            return;
        }

        if (this.measurementInfosPage.style.display !== 'none') {
            this.showPage(this.chargingSessionsPage);
            return;
        }

        if (this.verificationReportPage.style.display !== 'none') {
            this.leaveVerificationReport();
            return;
        }

        // One level back within the settings page, not out of it: from the
        // trusted origins sub-page to the settings menu.
        if (this.settingsPage.style.display !== 'none' &&
            this._chargyApp?.settingsPageGoBack() === true) {
            return;
        }

        if (this.chargingSessionsPage.style.display !== 'none' ||
            this.publicKeyInfoPage.style.display     !== 'none' ||
            this.liveLinkPage.style.display        !== 'none' ||
            this.settingsPage.style.display        !== 'none' ||
            this.aboutPage.style.display           !== 'none' ||
            this.issueTrackerPage.style.display    !== 'none') {
            this.showPage(this.startPage);
            return;
        }

        const nativeNavigator = navigator as Navigator & {
            app?: { exitApp?: () => void };
        };
        nativeNavigator.app?.exitApp?.();
    }


    onDeviceReady() {

        const me = this;

        this.importantInfo              = document.getElementById("importantInfo")              as HTMLDivElement;
        this.startPage                  = document.getElementById("startPage")                  as HTMLDivElement;
        this.chargingSessionsPage       = document.getElementById("chargingSessionsPage")       as HTMLDivElement;
        this.publicKeyInfoPage           = document.getElementById("publicKeyInfoPage")           as HTMLDivElement;
        this.liveLinkPage               = document.getElementById("liveLinkPage")               as HTMLDivElement;
        this.settingsPage               = document.getElementById("settingsPage")               as HTMLDivElement;
        this.measurementInfosPage       = document.getElementById("measurementInfosPage")       as HTMLDivElement;
        this.cryptoDetailsPage          = document.getElementById("cryptoDetailsPage")          as HTMLDivElement;
        this.verificationReportPage     = document.getElementById("verificationReportPage")     as HTMLDivElement;
        this.issueTrackerPage           = document.getElementById("issueTrackerPage")           as HTMLDivElement;
        this.aboutPage                  = document.getElementById("aboutPage")                  as HTMLDivElement;

        (document.getElementById('publicKeyBackButton') as HTMLButtonElement).onclick = () => { this.showPage(this.startPage); };
        (document.getElementById('verificationReportBackButton') as HTMLButtonElement).onclick = (): void => { this.leaveVerificationReport(); };
        (document.getElementById('liveLinkBackButton')  as HTMLButtonElement).onclick = () => { this.showPage(this.startPage); };

        (document.getElementById('settingsBackButton')  as HTMLButtonElement).onclick = () => {
            if (this._chargyApp?.settingsPageGoBack() !== true)
                this.showPage(this.startPage);
        };

        document.addEventListener('backbutton', (event: Event) => { this.handleBackButton(event); }, false);

        this._chargyApp                 = new ChargyApp(this, this.UILanguage);
        (document.getElementById('exportButton') as HTMLButtonElement).onclick = () => {
            void this._chargyApp.exportCurrentSession();
        };

        this.settingsButton             = document.getElementById('settingsButton')             as HTMLButtonElement;
        this.settingsButton.onclick     = () => {
            this._chargyApp.showSettingsMenu();
            this.showPage(this.settingsPage);
        };

        this.languageButton             = document.getElementById('languageButton')             as HTMLButtonElement;
        this.languageMenuDiv            = document.getElementById('languageMenu')               as HTMLDivElement;
        this.languageFlagImage          = document.getElementById('languageFlag')               as HTMLImageElement;
        this.aboutButton                = document.getElementById('aboutButton')                 as HTMLButtonElement;
        this.setupLanguageSelector();
        void this.setUILanguage(this.UILanguage, false);
        this.setupAboutPage();

        const fileInputButton             = <HTMLButtonElement> document.getElementById('fileInputButton');
        const fileInput                   = <HTMLInputElement>  document.getElementById('fileInput');
        fileInputButton.onclick         = () => {
            this.importantInfo.style.display  = 'none';
            this.importantInfo.innerHTML      = '';
            fileInput.value = '';
            fileInput.click();
        }

        fileInput.onchange = async (event: Event) => {
            const input = event.target;
            if (input instanceof HTMLInputElement && input.files != null)
                await this.readAndParseFiles(input.files);
        };

        this.setupBrowserDragAndDrop();

        const pasteButton                 = <HTMLButtonElement> document.getElementById('pasteButton');
        pasteButton.onclick             = async () => {
            if (pasteButton.disabled)
                return;

            pasteButton.disabled = true;
            pasteButton.setAttribute('aria-busy', 'true');

            try
            {
                await this.PasteFile();
            }
            finally
            {
                pasteButton.disabled = false;
                pasteButton.setAttribute('aria-busy', 'false');
            }
        };

        this.qrScanButton                        = document.getElementById('qrScanButton')                        as HTMLButtonElement;
        this.qrCodeScannerDiv                    = document.getElementById('qrCodeScanner')                       as HTMLDivElement;
        this.qrCodeScannerVideo                  = document.getElementById('qrCodeScannerVideo')                  as HTMLVideoElement;
        this.qrCodeScannerCanvas                 = document.getElementById('qrCodeScannerCanvas')                 as HTMLCanvasElement;
        this.qrCodeScannerStatusDiv              = document.getElementById('qrCodeScannerStatus')                 as HTMLDivElement;
        this.qrCodeScannerErrorDiv               = document.getElementById('qrCodeScannerError')                  as HTMLDivElement;
        this.qrCodeScannerResultDiv              = document.getElementById('qrCodeScannerResult')                 as HTMLDivElement;
        this.qrCodeScannerResultText             = document.getElementById('qrCodeScannerResultText')            as HTMLPreElement;
        this.qrCodeScannerRawContentDiv = document.getElementById('qrCodeScannerRawContent') as HTMLDivElement;
        this.qrCodeScannerTrustAnchorDiv = document.getElementById('qrCodeScannerTrustAnchorPreview') as HTMLDivElement;
        this.qrCodeScannerTrustAnchorActionsDiv = document.getElementById('qrCodeScannerTrustAnchorActions') as HTMLDivElement;
        this.qrCodeScannerURLActionsDiv          = document.getElementById('qrCodeScannerURLActions')            as HTMLDivElement;
        this.qrCodeScannerOpenURLButton          = document.getElementById('qrCodeScannerOpenURLButton')         as HTMLButtonElement;
        this.qrCodeScannerRescanButton           = document.getElementById('qrCodeScannerRescanButton')          as HTMLButtonElement;
        this.qrCodeScannerCancelButton           = document.getElementById('qrCodeScannerCancelButton')          as HTMLButtonElement;

        this.qrScanButton.onclick = async (event: MouseEvent) => {
            event.preventDefault();
            await this.openQRCodeScanner();
        };

        this.qrCodeScannerCancelButton.onclick = (event: MouseEvent) => {
            event.preventDefault();
            this.closeQRCodeScanner();
        };

        this.qrCodeScannerRescanButton.onclick = async (event: MouseEvent) => {
            event.preventDefault();
            if (this.qrCodeScannerStream === null) await this.openQRCodeScanner();
            else this.resumeQRCodeScanner();
        };

        this.qrCodeScannerOpenURLButton.onclick = (event: MouseEvent) => {
            event.preventDefault();

            if (this.qrCodeScannerLastURL != null)
            {
                window.open(this.qrCodeScannerLastURL.href, '_blank', 'noopener');
                this.setQRCodeScannerStatus(this.t('urlWasOpened'));
            }
        };

        void this.updateQRCodeScannerAvailability();

        if (typeof navigator.mediaDevices?.addEventListener === 'function')
        {
            navigator.mediaDevices.addEventListener('devicechange', () => {
                void this.updateQRCodeScannerAvailability();
            });
        }



    //#region ChargingSessions Back-Swipe

    function getChargingSessionsPagePosition(e: MouseEvent | TouchEvent) {

      me.chargingSessionsPage_MovementStartX = swipeClientX(e);

    };

    function releaseChargingSessionsPagePosition(e: MouseEvent | TouchEvent) {

      const distance = swipeClientX(e) - (me.chargingSessionsPage_MovementStartX ?? 0);

      const target = e.target as HTMLElement;

      if (target.id == "map")
        return;

      if (target.parentElement    != null)
      {

        if (target.parentElement.id == "map")
          return;

        if (target.parentElement.parentElement != null)
        {

          if (target.parentElement.parentElement.id == "map")
            return;

          if (target.parentElement.parentElement.parentElement != null)
          {

            if (target.parentElement.parentElement.parentElement.id == "map")
              return;

            if (target.parentElement.parentElement.parentElement.parentElement != null)
            {

              if (target.parentElement.parentElement.parentElement.parentElement.id == "map")
                return;

            }

          }

        }

      }

      if (distance > me.chargingSessionsPage.clientWidth / 2)
      {
        app.showPage(me.startPage);
        e.preventDefault();
        e.stopPropagation();
      }

    };

    this.chargingSessionsPage.addEventListener('mousedown',  getChargingSessionsPagePosition,     false);
    this.chargingSessionsPage.addEventListener('touchstart', getChargingSessionsPagePosition,     false);

    this.chargingSessionsPage.addEventListener('mouseup',    releaseChargingSessionsPagePosition, false);
    this.chargingSessionsPage.addEventListener('touchend',   releaseChargingSessionsPagePosition, false);

    //#endregion

    //#region measurementInfosPage Back-Swipe

    function getmeasurementInfosPagePosition(e: MouseEvent | TouchEvent) {

        me.measurementInfosPage_MovementStartX = swipeClientX(e);

    };

    function releasemeasurementInfosPagePosition(e: MouseEvent | TouchEvent) {

        const distance = swipeClientX(e) - (me.measurementInfosPage_MovementStartX ?? 0);

        const target = e.target as HTMLElement;

        if (target.id == "map")
        return;

        if (target.parentElement    != null)
        {

        if (target.parentElement.id == "map")
            return;

        if (target.parentElement.parentElement != null)
        {

            if (target.parentElement.parentElement.id == "map")
            return;

            if (target.parentElement.parentElement.parentElement != null)
            {

            if (target.parentElement.parentElement.parentElement.id == "map")
                return;

            if (target.parentElement.parentElement.parentElement.parentElement != null)
            {

                if (target.parentElement.parentElement.parentElement.parentElement.id == "map")
                return;

            }

            }

          }

        }

        if (distance > me.measurementInfosPage.clientWidth / 2)
        {
            app.showPage(app.chargingSessionsPage);
            e.preventDefault();
            e.stopPropagation();
        }

    };    

    this.measurementInfosPage.addEventListener('mousedown',  getmeasurementInfosPagePosition,     false);
    this.measurementInfosPage.addEventListener('touchstart', getmeasurementInfosPagePosition,     false);

    this.measurementInfosPage.addEventListener('mouseup',    releasemeasurementInfosPagePosition, false);
    this.measurementInfosPage.addEventListener('touchend',   releasemeasurementInfosPagePosition, false);

    //#endregion

    //#region cryptoDetailsPage Back-Swipe

    function getCryptoDetailsPagePosition(e: MouseEvent | TouchEvent) {

        me.cryptoDetailsPage_MovementStartX = swipeClientX(e);

    };

    function releaseCryptoDetailsPagePosition(e: MouseEvent | TouchEvent) {

        const distance = swipeClientX(e) - (me.cryptoDetailsPage_MovementStartX ?? 0);

        const target = e.target as HTMLElement;

        if (target.id == "map")
        return;

        if (target.parentElement    != null)
        {

        if (target.parentElement.id == "map")
            return;

        if (target.parentElement.parentElement != null)
        {

            if (target.parentElement.parentElement.id == "map")
            return;

            if (target.parentElement.parentElement.parentElement != null)
            {

            if (target.parentElement.parentElement.parentElement.id == "map")
                return;

            if (target.parentElement.parentElement.parentElement.parentElement != null)
            {

                if (target.parentElement.parentElement.parentElement.parentElement.id == "map")
                return;

            }

            }

          }

        }

        if (distance > me.cryptoDetailsPage.clientWidth / 2)
        {
            app.showPage(app.cryptoDetailsReturnPage ?? app.measurementInfosPage);
            e.preventDefault();
            e.stopPropagation();
        }

    };

    this.cryptoDetailsPage.addEventListener('mousedown',  getCryptoDetailsPagePosition,     false);
    this.cryptoDetailsPage.addEventListener('touchstart', getCryptoDetailsPagePosition,     false);

    this.cryptoDetailsPage.addEventListener('mouseup',    releaseCryptoDetailsPagePosition, false);
    this.cryptoDetailsPage.addEventListener('touchend',   releaseCryptoDetailsPagePosition, false);

    //#endregion
  

    //#region Create the map

    // @ts-expect-error Leaflet is provided globally by the runtime bundle.
    this.map = L.map('map').setView([49.7325504,10.1424442], 13);

    // @ts-expect-error Leaflet is provided globally by the runtime bundle.
    
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 18,
            attribution: '<a href="http://openstreetmap.org">OSM</a> contr., ' +
                '<a href="http://creativecommons.org/licenses/by-sa/2.0/">CC-BY-SA</a>, ' +
                'Imagery © <a href="http://mapbox.com">Mapbox</a>'
        }).addTo(this.map);
    
    /*L.tileLayer('https://{s}.tiles.mapbox.com/v4/ahzf.nc811hb2/{z}/{x}/{y}.png?' +
                'access_token=pk.eyJ1IjoiYWh6ZiIsImEiOiJOdEQtTkcwIn0.Cn0iGqUYyA6KPS8iVjN68w',
                {
                  maxZoom:      18,
                  attribution:  '<a href="http://openstreetmap.org">OSM</a> contr., ' +
                                '<a href="http://creativecommons.org/licenses/by-sa/2.0/">CC-BY-SA</a>, ' +
                                'Imagery © <a href="http://mapbox.com">Mapbox</a>'
                }).addTo(this.map);
*/
    //#endregion

	  app.showPage(this.startPage);
    const verification = new URLSearchParams(window.location.search).get('verify');
    if (verification !== null) {
      try {
        if (!/^[A-Za-z0-9_-]+$/.test(verification) || verification.length % 4 === 1 || verification.length > 16 * 1024 * 1024) throw new Error('Invalid verification input');
        const binary = atob(verification.replace(/-/g, '+').replace(/_/g, '/'));
        void this._chargyApp.detectContentFormat({ name: 'verification', type: 'application/octet-stream', data: Uint8Array.from(binary, char => char.charCodeAt(0)) });
      } catch (error) { this.doGlobalError(this.t('invalidChargeTransparencyRecord'), error); }
    }

    
  }

  //#region UI language handling

  private getInitialUILanguage(): SupportedLanguage
  {
    return resolveInitialUILanguage(
      localStorage.getItem('ChargyUILanguage'),
      [ navigator.language, ...(navigator.languages ?? []) ]
    );
  }

  private setupLanguageSelector(): void
  {
    this.languageButton.onclick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();

      const isOpen = this.languageMenuDiv.classList.toggle('open');
      this.languageButton.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    };

    for (const languageMenuButton of Array.from(this.languageMenuDiv.querySelectorAll<HTMLButtonElement>('button[data-language]')))
    {
      languageMenuButton.onclick = async (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();

        const language = languageMenuButton.dataset['language'];
        if (isSupportedLanguage(language))
          await this.setUILanguage(language);
      };
    }

    document.addEventListener('click', () => {
      this.languageMenuDiv.classList.remove('open');
      this.languageButton.setAttribute('aria-expanded', 'false');
    });
  }

  private async setUILanguage(language: SupportedLanguage,
                              persist:  boolean = true): Promise<void>
  {
    this.UILanguage = language;
    this._chargyApp.setUILanguage(language);
    if (this.qrCodeScannerTrustAnchor !== null) {
      if (this.qrCodeScannerTrustAnchorData !== null) void this.refreshQRCodeScannerTrustAnchorData();
      else this.showTrustAnchor(this.qrCodeScannerTrustAnchor, this.qrCodeScannerEmbeddedStatement ?? undefined, this.qrCodeScannerHistoricalReference);
    }


    if (persist)
      localStorage.setItem('ChargyUILanguage', language);

    this.applyTranslations();
    await this._chargyApp.refreshVisibleContent();

    if (this.qrScanButton != null)
      await this.updateQRCodeScannerAvailability();
  }

  private applyTranslations(): void
  {
    document.documentElement.lang = this.UILanguage;

    for (const element of Array.from(document.querySelectorAll<HTMLElement>('[data-i18n-key]')))
    {
      const key = element.dataset['i18nKey'];
      if (key != null)
        element.innerHTML = this.t(key);
    }

    for (const element of Array.from(document.querySelectorAll<HTMLElement>('[data-i18n-title-key]')))
    {
      const key = element.dataset['i18nTitleKey'];
      if (key != null)
        element.title = this.t(key);
    }

    for (const element of Array.from(document.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder-key]')))
    {
      const key = element.dataset['i18nPlaceholderKey'];
      if (key != null)
        element.placeholder = this.t(key);
    }

    for (const element of Array.from(document.querySelectorAll<HTMLElement>('[data-i18n-aria-label-key]')))
    {
      const key = element.dataset['i18nAriaLabelKey'];
      if (key != null)
        element.setAttribute('aria-label', this.t(key));
    }

    this.languageButton.title = this.t('languageButtonTitle');
    this.languageButton.setAttribute('aria-label', this.languageButton.title);
    this.languageMenuDiv.classList.remove('open');
    this.languageButton.setAttribute('aria-expanded', 'false');
    this.languageFlagImage.src = 'images/flags/' + this.UILanguage + '.svg';

    const chargyCoreHashText = this.aboutPage?.querySelector<HTMLDivElement>('#chargyCoreHash #text');
    if (chargyCoreHashText != null)
      chargyCoreHashText.textContent = this.t('chargyCoreHashLabel').replace('{version}', __CHARGY_CORE_VERSION__);

    for (const languageMenuButton of Array.from(this.languageMenuDiv.querySelectorAll<HTMLButtonElement>('button[data-language]')))
    {
      const isActive = languageMenuButton.dataset['language'] === this.UILanguage;
      languageMenuButton.classList.toggle('active', isActive);
      languageMenuButton.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
  }

  private t(key: string): string
  {
    return this._chargyApp.getLocalizedMessage(key);
  }

  //#endregion
  
  onPause() {
    this.closeQRCodeScanner();
  }

  onDeviceResume() {
    void this.updateQRCodeScannerAvailability();
  }


  //#region QR code scanner

  private async updateQRCodeScannerAvailability(): Promise<void>
  {

    const mediaDevices = navigator.mediaDevices;

    if (mediaDevices == null || typeof mediaDevices.getUserMedia !== 'function')
    {
      this.setQRCodeScannerButtonAvailability(false, this.t('cameraAccessUnsupported'));
      return;
    }

    if (typeof mediaDevices.enumerateDevices !== 'function')
    {
      this.setQRCodeScannerButtonAvailability(true, this.t('scanQRCodeWithCamera'));
      return;
    }

    try
    {
      const devices   = await mediaDevices.enumerateDevices();
      const hasCamera = devices.some(device => device.kind === 'videoinput');

      this.setQRCodeScannerButtonAvailability(
        hasCamera,
        hasCamera
          ? this.t('scanQRCodeWithCamera')
          : this.t('noCameraAvailable')
      );
    }
    catch
    {
      // Some WebViews do not expose their devices before the first permission request.
      this.setQRCodeScannerButtonAvailability(true, this.t('scanQRCodeWithCamera'));
    }

  }

  private setQRCodeScannerButtonAvailability(isAvailable: boolean,
                                             title:       string): void
  {
    this.qrCodeScannerIsAvailable       = isAvailable;
    this.qrCodeScannerAvailabilityTitle = title;
    this.refreshQRCodeScannerButtonState();
  }

  private refreshQRCodeScannerButtonState(): void
  {
    if (this.qrScanButton == null)
      return;

    const scannerIsActive = this.qrCodeScannerIsOpening || this.qrCodeScannerStream != null;

    this.qrScanButton.disabled = !this.qrCodeScannerIsAvailable || scannerIsActive;
    this.qrScanButton.title    = this.qrCodeScannerAvailabilityTitle;
    this.qrScanButton.setAttribute('aria-busy', this.qrCodeScannerIsOpening ? 'true' : 'false');
  }

  private async requestAndroidCameraPermission(): Promise<boolean>
  {

    if (typeof cordova === 'undefined' || cordova.platformId !== 'android')
      return true;

    const permissions = cordova.plugins?.permissions;

    if (permissions == null || typeof permissions.requestPermission !== 'function')
      return false;

    return await new Promise<boolean>(resolve => {
      permissions.requestPermission(
        permissions.CAMERA,
        (status: { hasPermission?: boolean }) => { resolve(status?.hasPermission === true); },
        () => { resolve(false); }
      );
    });

  }

  private async openQRCodeScanner(): Promise<void>
  {

    if (!this.qrCodeScannerIsAvailable ||
         this.qrCodeScannerIsOpening   ||
         this.qrCodeScannerStream != null)
      return;

    const requestId = ++this.qrCodeScannerRequestId;
    this.qrCodeScannerIsOpening = true;
    this.refreshQRCodeScannerButtonState();

    this.resetQRCodeScannerDialog(this.t('cameraPermissionRequested'));
    this.qrCodeScannerDiv.style.display = 'flex';

    try
    {
      if (!await this.requestAndroidCameraPermission())
      {
        if (requestId !== this.qrCodeScannerRequestId)
          return;

        this.closeQRCodeScanner();
        this.doGlobalError(this.t('cameraAccessDeniedSettings'));
        return;
      }

      if (requestId !== this.qrCodeScannerRequestId)
        return;

      this.setQRCodeScannerStatus(this.t('cameraStarting'));

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width:      { ideal: 1920 },
          height:     { ideal: 1080 },
          frameRate:  { ideal: 24 }
        }
      });

      if (requestId !== this.qrCodeScannerRequestId ||
          this.qrCodeScannerDiv.style.display !== 'flex')
      {
        for (const track of stream.getTracks())
          track.stop();
        return;
      }

      this.qrCodeScannerStream          = stream;
      this.qrCodeScannerVideo.srcObject = stream;

      await this.qrCodeScannerVideo.play();

      if (requestId !== this.qrCodeScannerRequestId)
        return;

      this.resumeQRCodeScanner();
    }
    catch (exception)
    {
      if (requestId !== this.qrCodeScannerRequestId)
        return;

      const exceptionName = exception instanceof DOMException
                              ? exception.name
                              : '';

      this.closeQRCodeScanner();
      this.doGlobalError(
        exceptionName === 'NotAllowedError' || exceptionName === 'SecurityError'
          ? this.t('cameraAccessDenied')
          : this.t('cameraCouldNotStart'),
        exception
      );
    }
    finally
    {
      if (requestId === this.qrCodeScannerRequestId)
      {
        this.qrCodeScannerIsOpening = false;
        this.refreshQRCodeScannerButtonState();
      }
    }

  }

  private closeQRCodeScanner(): void
  {
    this.stopQRCodeScannerCamera();
    this.qrCodeScannerDiv.style.display = 'none';
    this.resetQRCodeScannerDialog('');
  }

  private stopQRCodeScannerCamera(): void
  {

    this.qrCodeScannerRequestId++;
    this.qrCodeScannerIsOpening = false;

    if (this.qrCodeScannerAnimationFrame != null)
    {
      cancelAnimationFrame(this.qrCodeScannerAnimationFrame);
      this.qrCodeScannerAnimationFrame = null;
    }

    if (this.qrCodeScannerVideo != null)
    {
      this.qrCodeScannerVideo.pause();
      this.qrCodeScannerVideo.srcObject = null;
    }

    if (this.qrCodeScannerStream != null)
    {
      for (const track of this.qrCodeScannerStream.getTracks())
        track.stop();

      this.qrCodeScannerStream = null;
    }


    this.qrCodeScannerIsProcessing = false;
    this.qrCodeScannerLastScanTime = 0;
    this.qrCodeScannerScanCount    = 0;
    this.qrCodeScannerLastText     = null;
    this.qrCodeScannerLastURL      = null;
    this.refreshQRCodeScannerButtonState();

  }

  private resumeQRCodeScanner(): void
  {
    this.qrCodeScannerIsProcessing = false;
    this.qrCodeScannerLastScanTime = 0;
    this.qrCodeScannerScanCount    = 0;
    this.qrCodeScannerLastText     = null;
    this.qrCodeScannerLastURL      = null;
    this.resetQRCodeScannerDialog(this.t('cameraReady'));

    if (this.qrCodeScannerAnimationFrame == null)
      this.qrCodeScannerAnimationFrame = requestAnimationFrame(timestamp => { this.scanQRCodeFrame(timestamp); });
  }

    private resetQRCodeScannerDialog(statusText: string): void
    {
        this.qrCodeScannerTrustAnchorAbort?.abort();
        this.qrCodeScannerTrustAnchorAbort = null;
        this.qrCodeScannerTrustAnchorData = null;
        const intro = this.qrCodeScannerDiv.querySelector<HTMLElement>(".headline .intro");
        if (intro !== null) {
            intro.dataset["i18nKey"] = "scanQRCodeLabel";
            intro.textContent = this.t("scanQRCodeLabel");
        }
        this.qrCodeScannerRescanButton.style.removeProperty("display");

        this.qrCodeScannerErrorDiv.textContent             = "";
        this.qrCodeScannerStatusDiv.textContent            = statusText;
        this.qrCodeScannerResultDiv.style.display          = "none";
        this.qrCodeScannerURLActionsDiv.style.display      = "none";
        this.qrCodeScannerResultText.textContent           = "";
        this.qrCodeScannerTrustAnchor                      = null;
        this.qrCodeScannerPreviewGeneration++;
        this.qrCodeScannerTrustAnchorDiv.replaceChildren();
        this.qrCodeScannerTrustAnchorActionsDiv.replaceChildren();
        this.qrCodeScannerTrustAnchorActionsDiv.hidden = true;
        this.qrCodeScannerTrustAnchorDiv.hidden            = true;
        this.qrCodeScannerRawContentDiv.hidden             = false;
        this.qrCodeScannerDiv.classList.remove("showingTrustAnchor");

    }

  private setQRCodeScannerStatus(statusText: string): void
  {
    this.qrCodeScannerStatusDiv.textContent = statusText;
  }

  private readQRCodeFromVideoFrame(maxDimension: number): string|undefined
  {
    const sourceWidth  = this.qrCodeScannerVideo.videoWidth;
    const sourceHeight = this.qrCodeScannerVideo.videoHeight;
    const scale        = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight));
    const targetWidth  = Math.max(1, Math.round(sourceWidth  * scale));
    const targetHeight = Math.max(1, Math.round(sourceHeight * scale));
    const context      = this.qrCodeScannerCanvas.getContext('2d', { willReadFrequently: true });

    if (context == null)
      return undefined;

    if (this.qrCodeScannerCanvas.width !== targetWidth)
      this.qrCodeScannerCanvas.width = targetWidth;

    if (this.qrCodeScannerCanvas.height !== targetHeight)
      this.qrCodeScannerCanvas.height = targetHeight;

    context.drawImage(
      this.qrCodeScannerVideo,
      0,
      0,
      targetWidth,
      targetHeight
    );

    const imageData = context.getImageData(0, 0, targetWidth, targetHeight);
    return readQRCodeTextFromImageData({
      data:   imageData.data,
      width:  imageData.width,
      height: imageData.height
    });
  }

  private scanQRCodeFrame(timestamp: number): void
  {
    this.qrCodeScannerAnimationFrame = null;

    if (this.qrCodeScannerDiv.style.display !== 'flex')
      return;

    if (!this.qrCodeScannerIsProcessing &&
         timestamp - this.qrCodeScannerLastScanTime >= this.qrCodeScannerScanIntervalMs &&
         this.qrCodeScannerVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
         this.qrCodeScannerVideo.videoWidth  > 0 &&
         this.qrCodeScannerVideo.videoHeight > 0)
    {
      this.qrCodeScannerLastScanTime = timestamp;
      this.qrCodeScannerScanCount++;

      let qrText = this.readQRCodeFromVideoFrame(this.qrCodeScannerRegularMaxDimension);

      if (qrText == null &&
          this.qrCodeScannerScanCount % this.qrCodeScannerDetailedScanFrequency === 0)
      {
        qrText = this.readQRCodeFromVideoFrame(this.qrCodeScannerDetailedMaxDimension);
      }

      if (qrText != null && qrText !== this.qrCodeScannerLastText)
      {
        this.qrCodeScannerLastText = qrText;
        void this.handleScannedQRCodeText(qrText);
      }
    }

    if (this.qrCodeScannerDiv.style.display === 'flex')
      this.qrCodeScannerAnimationFrame = requestAnimationFrame(nextTimestamp => { this.scanQRCodeFrame(nextTimestamp); });

  }

  private async handleScannedQRCodeText(qrText: string): Promise<void>
  {
    this.qrCodeScannerIsProcessing = true;
    this.setQRCodeScannerStatus(this.t('qrCodeDetected'));
    const anchor = parseScannedTrustAnchor(qrText);
    if (anchor.kind === 'anchor') { this.showTrustAnchor(anchor.preview); return; }
    if (anchor.kind === 'invalid') {
        this.showQRCodeScannerRejectedText(qrText, this.t('trustAnchorInvalid') + ' ' + anchor.message);
        this.qrCodeScannerURLActionsDiv.style.display = 'none'; this.qrCodeScannerLastURL = null;
        return;
    }

    const detected = await this._chargyApp.detectContentFormat(
      {
        name: 'qr-code.txt',
        type: 'text/plain',
        data: new TextEncoder().encode(qrText)
      },
      errorMessage => { this.showQRCodeScannerRejectedText(qrText, errorMessage); }
    );

    if (detected)
      this.closeQRCodeScanner();
  }

    public showTrustAnchor(preview: TrustAnchorPreview, supplied?: StoredTrustAnchorData, historicalReference: boolean = false): void
    {
        this.qrCodeScannerEmbeddedStatement = supplied ?? null;
        this.qrCodeScannerHistoricalReference = historicalReference;
        this.qrCodeScannerTrustAnchorAbort?.abort();
        this.qrCodeScannerTrustAnchorAbort = null;
        this.qrCodeScannerTrustAnchorData = null;
        const generation = ++this.qrCodeScannerPreviewGeneration;
        this.qrCodeScannerTrustAnchor = preview;
        this.stopQRCodeScannerCamera();
        this.qrCodeScannerDiv.style.display = "block";
        this.qrCodeScannerDiv.classList.add("showingTrustAnchor");
        const intro = this.qrCodeScannerDiv.querySelector<HTMLElement>(".headline .intro");
        if (intro !== null) {
            intro.dataset["i18nKey"] = "trustAnchorPreviewTitle";
            intro.textContent = this.t("trustAnchorPreviewTitle");
        }
        this.qrCodeScannerRescanButton.style.display = "none";
        this.qrCodeScannerErrorDiv.textContent = "";
        this.qrCodeScannerResultDiv.style.display = "flex";
        this.qrCodeScannerRawContentDiv.hidden = true;
        this.qrCodeScannerURLActionsDiv.style.display = "none";
        this.qrCodeScannerLastURL = null;
        this.qrCodeScannerTrustAnchorDiv.hidden = false;
        this.qrCodeScannerTrustAnchorDiv.dataset["stage"] = "preview";
        this.qrCodeScannerTrustAnchorDiv.setAttribute("aria-busy", "false");
        this.mountQRCodeScannerTrustAnchorContent(renderTrustAnchorPreview(
            preview, this.UILanguage, key => this.t(key), {
                onImport: () => { void this.importQRCodeScannerTrustAnchor(preview, generation); },
                onDiscard: () => { this.closeQRCodeScanner(); }
            }
        ));
        if (supplied !== undefined)
            this.qrCodeScannerTrustAnchorDiv.appendChild(document.createElement('p')).textContent = this.t('poiEmbeddedImportNotice');
        this.setQRCodeScannerStatus("");
    }

    private async importQRCodeScannerTrustAnchor(preview: TrustAnchorPreview, generation: number): Promise<void>
    {
        if (generation !== this.qrCodeScannerPreviewGeneration)
            return;
        const controls = [...this.qrCodeScannerDiv.querySelectorAll<HTMLButtonElement>("button")]
            .map(button => ({ button, disabled: button.disabled }));
        for (const { button } of controls)
            if (button.dataset["action"] !== "discard")
                button.disabled = true;
        const controller = new AbortController();
        this.qrCodeScannerTrustAnchorAbort?.abort();
        this.qrCodeScannerTrustAnchorAbort = controller;
        this.qrCodeScannerTrustAnchorDiv.setAttribute("aria-busy", "true");
        this.qrCodeScannerErrorDiv.textContent = "";
        this.setQRCodeScannerStatus(this.t("trustDataLoading"));
        let phase: "download" | "storage" = "download";
        try {
            const data = this.qrCodeScannerEmbeddedStatement !== null
                ? parseTrustAnchorData(preview.anchor, this.qrCodeScannerEmbeddedStatement, bundledTrustedPublicKeys)
                : await downloadTrustAnchorData(preview.anchor, {
                signal: controller.signal, allowances: transportAllowances, additionalKeys: bundledTrustedPublicKeys
            });
            if (generation !== this.qrCodeScannerPreviewGeneration)
                return;
            this.qrCodeScannerTrustAnchorData = data;
            phase = "storage";
            let { record, deleted } = await this._chargyApp.trustStore.trustSnapshot(trustAnchorStorageId(preview.anchor));
            controller.signal.throwIfAborted();
            if (generation !== this.qrCodeScannerPreviewGeneration)
                return;
            const validation = validateTrustAnchorData(preview.anchor, data, record, bundledTrustedPublicKeys, deleted);
            let preserveCurrentReference = false;
            if (this.qrCodeScannerHistoricalReference && !data.statement.isValidAt(Date.now()) && record?.downloadedData !== undefined) {
                try {
                    preserveCurrentReference = validateTrustAnchorData(preview.anchor,
                        parseTrustAnchorData(preview.anchor,record.downloadedData,bundledTrustedPublicKeys),record,bundledTrustedPublicKeys,deleted).canTrustKeys;
                }
                catch { /* A malformed stored reference may be replaced by a genuinely verified one. */ }
            }
            if (validation.canTrustKeys || this.qrCodeScannerHistoricalReference &&
                validateHistoricalReferenceData(preview.anchor,data,record,bundledTrustedPublicKeys,deleted).canTrustKeys) {
                if (!preserveCurrentReference)
                    await this._chargyApp.trustStore.importAnchor(preview.anchor, preview.text, data.document, controller.signal);
                ({ record, deleted } = await this._chargyApp.trustStore.trustSnapshot(trustAnchorStorageId(preview.anchor)));
            }
            if (generation === this.qrCodeScannerPreviewGeneration) {
                this.renderQRCodeScannerTrustAnchorData(preview, data, record, deleted);
                this._chargyApp.refreshTrustManagement();
            }
        }
        catch {
            if (generation === this.qrCodeScannerPreviewGeneration && !controller.signal.aborted) {
                if (phase === "storage" && this.qrCodeScannerTrustAnchorData !== null)
                    this.renderQRCodeScannerTrustAnchorData(preview, this.qrCodeScannerTrustAnchorData, undefined,
                        new Set(bundledTrustedPublicKeys.map(key => key.id)));
                this.qrCodeScannerErrorDiv.textContent = this.t(phase === "download" ? "trustDataDownloadFailed" : "trustStorageError");
                this.qrCodeScannerTrustAnchorDiv.setAttribute("aria-busy", "false");
                this.setQRCodeScannerStatus("");
                for (const { button, disabled } of controls)
                    button.disabled = disabled;
            }
        }
        finally {
            if (this.qrCodeScannerTrustAnchorAbort === controller)
                this.qrCodeScannerTrustAnchorAbort = null;
        }
    }

    private renderQRCodeScannerTrustAnchorData(preview: TrustAnchorPreview, data: LoadedTrustAnchorData,
                                               record: StoredTrustAnchor | undefined, deleted: ReadonlySet<string>): void {
        const generation = ++this.qrCodeScannerPreviewGeneration;
        this.qrCodeScannerTrustAnchorDiv.dataset["stage"] = "downloaded";
        this.qrCodeScannerTrustAnchorDiv.setAttribute("aria-busy", "false");
        this.setQRCodeScannerStatus("");
        const content = renderTrustAnchorData(preview.anchor, data, {
            record, deleted, bundled: bundledTrustedPublicKeys, localize: key => this.t(key),
            historicalReference:this.qrCodeScannerHistoricalReference,
            onChange: async (keyId, trusted) => {
                if (generation !== this.qrCodeScannerPreviewGeneration || record === undefined)
                    return;
                await this._chargyApp.trustStore.setKeyTrust(record.id, keyId, trusted);
                if (generation === this.qrCodeScannerPreviewGeneration)
                    await this.refreshQRCodeScannerTrustAnchorData();
                this._chargyApp.refreshTrustManagement();
            }
        });
        const actions = content.appendChild(document.createElement("div"));
        actions.className = "trustAnchorPreviewActions";
        const reload = actions.appendChild(document.createElement("button"));
        reload.type = "button";
        reload.textContent = this.t("trustDataReload");
        reload.dataset["action"] = "reload";
        reload.onclick = (): void => { void this.importQRCodeScannerTrustAnchor(preview, generation); };
        const close = actions.appendChild(document.createElement("button"));
        close.type = "button";
        close.textContent = this.t("trustCloseLabel");
        close.dataset["action"] = "discard";
        close.onclick = (): void => { this.closeQRCodeScanner(); this._chargyApp.refreshSessionPOI(); };
        this.mountQRCodeScannerTrustAnchorContent(content);
    }

    private mountQRCodeScannerTrustAnchorContent(content: HTMLElement): void {
        const actions = content.querySelector<HTMLElement>(".trustAnchorPreviewActions");
        this.qrCodeScannerTrustAnchorActionsDiv.replaceChildren(...(actions === null ? [] : [actions]));
        this.qrCodeScannerTrustAnchorActionsDiv.hidden = actions === null;
        this.qrCodeScannerTrustAnchorDiv.replaceChildren(content);
    }

    private async refreshQRCodeScannerTrustAnchorData(): Promise<void> {
        const preview = this.qrCodeScannerTrustAnchor;
        const data = this.qrCodeScannerTrustAnchorData;
        const generation = this.qrCodeScannerPreviewGeneration;
        if (preview === null || data === null)
            return;
        const { record, deleted } = await this._chargyApp.trustStore.trustSnapshot(trustAnchorStorageId(preview.anchor));
        if (generation === this.qrCodeScannerPreviewGeneration)
            this.renderQRCodeScannerTrustAnchorData(preview, data, record, deleted);
    }


  private showQRCodeScannerRejectedText(qrText:      string,
                                        errorMessage: string): void
  {
    const url = this.tryParseQRCodeURL(qrText);

    this.qrCodeScannerErrorDiv.textContent        = errorMessage;
    this.qrCodeScannerResultDiv.style.display     = 'flex';
    this.qrCodeScannerResultText.textContent      = qrText;
    this.qrCodeScannerURLActionsDiv.style.display = url != null ? 'block' : 'none';
    this.qrCodeScannerLastURL                     = url;

    this.setQRCodeScannerStatus(
      url != null
        ? this.t('qrCodeContainsURL')
        : this.t('qrCodeContainsNoRecord')
    );
  }

  private tryParseQRCodeURL(qrText: string): URL|null
  {
    try
    {
      const url = new URL(qrText.trim());
      return url.protocol === 'https:' || url.protocol === 'http:'
               ? url
               : null;
    }
    catch
    {
      return null;
    }
  }

  //#endregion



  //#region Global error handling...

  doGlobalError(text:      string,
                context?:  unknown): void
  {

    //this.hideAllPages();
    //inputInfosDiv.style.display             = 'flex';
    //chargingSessionReportDiv.style.display  = 'none';
    //chargingSessionReportDiv.innerHTML      = '';
    this.importantInfo.style.display              = 'block';
    this.importantInfo.innerHTML                  = '<i class="fas fa-times-circle"></i> ' + text;

    console.log(text);
    console.log(context);

  }

  //#endregion

  async processFile(file: Blob, fileName: string): Promise<void> {
    await this._chargyApp.detectContentFormat({
      name: fileName,
      type: file.type,
      data: new Uint8Array(await file.arrayBuffer())
    });
  }

  private setupBrowserDragAndDrop(): void {
    if (typeof cordova !== 'undefined' &&
        (cordova.platformId === 'android' || cordova.platformId === 'ios'))
      return;

    this.startPage.addEventListener('dragenter', (event: DragEvent) => {
      event.preventDefault();
      this.startPage.classList.add('over');
    }, false);

    this.startPage.addEventListener('dragover', (event: DragEvent) => {
      event.stopPropagation();
      event.preventDefault();
      if (event.dataTransfer != null)
        event.dataTransfer.dropEffect = 'copy';
      this.startPage.classList.add('over');
    }, false);

    this.startPage.addEventListener('dragleave', (event: DragEvent) => {
      if (event.relatedTarget == null || !this.startPage.contains(event.relatedTarget as Node))
        this.startPage.classList.remove('over');
    }, false);

    this.startPage.addEventListener('drop', (event: DragEvent) => {
      event.stopPropagation();
      event.preventDefault();
      this.startPage.classList.remove('over');

      if (event.dataTransfer?.files != null && event.dataTransfer.files.length > 0)
        void this.readAndParseFiles(event.dataTransfer.files);
    }, false);
  }

  private setupAboutPage(): void {
    const version = (value?: string) => value?.replace(/^[^0-9]*/, '') ?? '';
    (document.getElementById('appVersion') as HTMLSpanElement).textContent = __APP_PACKAGE__.version;
    const versions: Record<string, string> = {
      chargyMobileVersion: __APP_PACKAGE__.version,
      chargyGUIVersion: guiPackageJson.version,
      chargyCoreVersion: __CHARGY_CORE_VERSION__ || corePackageJson.version,
      totp: version(__APP_PACKAGE__.dependencies['@open-charging-cloud/totp']),
      vanaheimrCOSE: __NPM_PACKAGE_VERSIONS__['@vanaheimr/cose'] ?? '',
      vanaheimrMetrologicalCBOR: __NPM_PACKAGE_VERSIONS__['@vanaheimr/metrological-cbor'] ?? '',
      nobleHashes: __NPM_PACKAGE_VERSIONS__['@noble/hashes'] ?? '',
      typeScript: version(__APP_PACKAGE__.devDependencies.typescript), SASS: version(__APP_PACKAGE__.devDependencies.sass),
      cordova: version(__APP_PACKAGE__.devDependencies.cordova),
      cordovaInAppBrowser: version(__APP_PACKAGE__.devDependencies['cordova-plugin-inappbrowser']),
      nobleCurves: __NPM_PACKAGE_VERSIONS__['@noble/curves'] ?? '',
      noblePostQuantum: __NPM_PACKAGE_VERSIONS__['@noble/post-quantum'] ?? '',
      base32Decode: __NPM_PACKAGE_VERSIONS__['base32-decode'] ?? '', bufferJS: version(__APP_PACKAGE__.dependencies.buffer),
      chartJS: version(__APP_PACKAGE__.dependencies['chart.js']), leafletJS: version(__APP_PACKAGE__.dependencies.leaflet),
      leafletAwesomeMarkers: version(__APP_PACKAGE__.dependencies['leaflet.awesome-markers']),
      pdfjsdist: __NPM_PACKAGE_VERSIONS__['pdfjs-dist'] ?? '', webpack: version(__APP_PACKAGE__.devDependencies.webpack),
      seekBzip: __NPM_PACKAGE_VERSIONS__['seek-bzip'] ?? '', fileType: __NPM_PACKAGE_VERSIONS__['file-type'] ?? '',
      isURLSuperb: __NPM_PACKAGE_VERSIONS__['is-url-superb'] ?? '',
      jsQR: __NPM_PACKAGE_VERSIONS__.jsqr ?? '', decimalJS: __NPM_PACKAGE_VERSIONS__['decimal.js'] ?? '',
      fontAwesome: '5.2.0'
    };
    for (const [id, packageVersion] of Object.entries(versions))
      for (const element of Array.from(document.querySelectorAll<HTMLSpanElement>(`#${id}`)))
        element.textContent = packageVersion;

    (this.aboutPage.querySelector('#chargyCoreHash #value') as HTMLDivElement).textContent = this.formatHash(__CHARGY_CORE_SHA512__);

    for (const link of Array.from(this.aboutPage.querySelectorAll<HTMLElement>('[href]'))) {
      link.onclick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();

        const url = link.getAttribute('href');
        if (url != null)
          this.openExternalURL(url);
      };
    }

    this.aboutButton.onclick = () => { this.showPage(this.aboutPage); void this.calculateApplicationHash(); };
    (document.getElementById('aboutBackButton') as HTMLButtonElement).onclick = () => { this.showPage(this.startPage); };
  }

  private formatHash(hash: string): string { return hash.match(/.{1,8}/g)?.join(' ') ?? hash; }

  public openExternalURL(url: string): void {
    let externalURL: URL;

    try {
      externalURL = new URL(url);
    } catch {
      return;
    }

    if (externalURL.protocol !== 'https:' && externalURL.protocol !== 'http:')
      return;

    if (typeof cordova !== 'undefined' &&
        (cordova.platformId === 'android' || cordova.platformId === 'ios') &&
        cordova.InAppBrowser?.open != null)
      cordova.InAppBrowser.open(externalURL.href, '_system');
    else
      window.open(externalURL.href, '_blank', 'noopener,noreferrer');
  }

  private async calculateApplicationHash(): Promise<void> {
    const target = this.aboutPage.querySelector('#applicationHash #value') as HTMLElement;
    if (target.dataset.ready === 'true') return;
    try {
      const hashes = await Promise.all(applicationFiles.map(async file => crypto.subtle.digest('SHA-512', await (await fetch(file)).arrayBuffer())));
      const length = hashes.reduce((sum, hash) => sum + hash.byteLength, 0);
      const combined = new Uint8Array(length); let offset = 0;
      for (const hash of hashes) { combined.set(new Uint8Array(hash), offset); offset += hash.byteLength; }
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-512', combined)), byte => byte.toString(16).padStart(2, '0')).join('');
      target.textContent = this.formatHash(hash); target.dataset.ready = 'true';
    } catch (error) { target.textContent = 'Hashwert konnte nicht berechnet werden.'; console.error(error); }
  }

  //#region Read and parse CTR file

  async readAndParseFiles(files: FileList | readonly File[]): Promise<void> {
    const filesToLoad = Array.from(files);

    if (filesToLoad.length === 0)
      return;

    this.importantInfo.style.display = 'none';
    this.importantInfo.innerHTML = '';

    try {
      const fileInfos = await Promise.all(filesToLoad.map(async file => {
        const name = file.name.trim() !== '' ? file.name : 'unknown';
        const rawData = await file.arrayBuffer();
        const type = browserFileTypeFromNameOrData(name, file.type, rawData);
        const normalizedName = browserFileNameFromNameAndType(name, type);

        return {
          name: normalizedName,
          path: 'file://' + normalizedName,
          type,
          data: normalizeDroppedSVGImageData(normalizedName, type, rawData)
        };
      }));

      await this._chargyApp.detectContentFormat(fileInfos);
    }
    catch (exception) {
      this.doGlobalError(this.t('invalidChargeTransparencyRecord'), exception);
    }
  }

  //#endregion

  //#region Process pasted CTR file

  async PasteFile(): Promise<void> {

    this.importantInfo.style.display  = 'none';
    this.importantInfo.innerHTML      = '';

    try {
      const usesNativeClipboard = typeof cordova !== 'undefined' &&
                                  (cordova.platformId === 'android' || cordova.platformId === 'ios');
      const content = usesNativeClipboard
        ? await readCordovaClipboardContent(cordova.exec.bind(cordova))
        : await readClipboardContent(navigator.clipboard);

      if (content.kind === 'file')
        await this.processFile(content.blob, content.fileName);
      else
        await this._chargyApp.detectContentFormat(content.text);

    }
    catch(exception) {
      this.doGlobalError(this.t('clipboardReadFailed'), exception);
    }

  }

//#endregion
  
}

const app = new App();
app.start();
