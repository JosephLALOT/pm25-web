import { Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import * as L from 'leaflet';
import { ApiData } from '../../core/api-data';
import { CATEGORIES, categoryOf } from '../../core/models';
import { heatImage } from './pm25-heat-layer';

@Component({
  imports: [RouterLink],
  selector: 'app-map-page',
  styleUrl: './map-page.scss',
  templateUrl: './map-page.html',
})
export class MapPage {
  private data = inject(ApiData);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  // la <div #map> du HTML
  private mapEl = viewChild.required<ElementRef<HTMLDivElement>>('map');

  readonly categories = CATEGORIES;
  get updatedAt() { return this.data.updatedAt; }

  private map?: L.Map;
  private markers = L.layerGroup();
  // heatmap PM2.5 : champ continu interpolé entre les villes (valeurs de
  // /overview), qui s'estompe loin des villes (voir pm25-heat-layer.ts)
  private heat = L.layerGroup();
  readonly showHeat = signal(true);
  // bouton « villes prioritaires seulement » (zone de Hanoi)
  readonly priorityOnly = signal(false);

  // villes triées de la pire à la meilleure, avec leur catégorie
  readonly sorted = computed(() =>
    [...this.data.cities()]
      .sort((a, b) => b.pm25 - a.pm25)
      .map(c => ({ ...c, cat: categoryOf(c.pm25) }))
      .filter(c => !this.priorityOnly() || c.priority)
  );
  readonly vietnam = computed(() => this.sorted().filter(c => c.group === 'vietnam'));
  readonly others  = computed(() => this.sorted().filter(c => c.group === 'other'));

  constructor() {
    // relit /overview à chaque visite : une ville ajoutée depuis l'admin
    // apparaît dès qu'elle a des données, sans recharger la page
    void this.data.load();
    // la carte ne peut être créée qu'une fois la <div> affichée à l'écran
    afterNextRender(() => this.initMap());
    // redessine les marqueurs quand la liste des villes change
    effect(() => this.drawMarkers(this.sorted()));
    // affiche ou masque la heatmap selon le bouton
    effect(() => this.applyHeatVisibility(this.showHeat()));
    // redessine la heatmap quand les villes changent
    effect(() => this.drawHeat(this.sorted()));
  }

  private initMap() {
    const map = L.map(this.mapEl().nativeElement).setView([14, 106], 5);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '© OpenStreetMap contributors',
    }).addTo(map);

    // la heatmap passe sous les marqueurs (overlayPane = 400) et laisse passer les clics
    const pane = map.createPane('heat');
    pane.style.zIndex = '350';
    pane.style.pointerEvents = 'none';

    this.markers.addTo(map);
    this.map = map;
    this.applyHeatVisibility(this.showHeat());
    this.drawHeat(this.sorted());
    this.drawMarkers(this.sorted());

    // quand on quitte la page, on détruit la carte proprement
    this.destroyRef.onDestroy(() => map.remove());
  }

  private drawMarkers(cities: ReturnType<typeof this.sorted>) {
    if (!this.map) return;
    this.markers.clearLayers();
    // on cadre la carte pour voir toutes les villes (une ville ajoutée peut être loin, ex. Toulouse)
    const bounds = L.latLngBounds(cities.map(c => [c.lat, c.lon] as L.LatLngTuple));
    if (bounds.isValid()) this.map.fitBounds(bounds, { padding: [40, 40], maxZoom: 8 });
    for (const c of cities) {
      L.circleMarker([c.lat, c.lon], {
        radius: 10,
        color: '#212121',
        weight: 2,
        fillColor: c.cat.color,
        fillOpacity: 0.9,
      })
        .bindTooltip(this.tooltip(c))
        .on('click', () => this.router.navigate(['/city', c.id]))
        .addTo(this.markers);
    }
  }

  togglePriorityOnly() {
    this.priorityOnly.update(v => !v);
  }

  toggleHeat() {
    this.showHeat.update(v => !v);
  }

  private drawHeat(cities: { lat: number; lon: number; pm25: number }[]) {
    if (!this.map) return;
    this.heat.clearLayers();
    const img = heatImage(cities);
    if (!img) return;
    L.imageOverlay(img.url, img.bounds, { pane: 'heat', interactive: false, className: 'pm25-heat' }).addTo(this.heat);
  }

  private applyHeatVisibility(show: boolean) {
    if (!this.map) return;
    if (show) this.heat.addTo(this.map);
    else this.heat.remove();
  }

  // construit en DOM (pas en HTML) car le nom de la station viendra de l'API
  private tooltip(c: { name: string; station: string; pm25: number; cat: { label: string } }): HTMLElement {
    const el = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = c.name;
    el.append(title, document.createElement('br'));
    if (c.station) el.append(`Forecast station: ${c.station}`, document.createElement('br'));
    el.append(`${c.pm25} µg/m³ (${c.cat.label})`);
    return el;
  }
}
