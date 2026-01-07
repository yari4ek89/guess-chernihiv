var map = L.map('map');
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(map);

let geom;
let oblastPolygon;
let currentMarker = null;
let allPlaces = [];
let cities = [];
let towns = [];
let villages = [];
let attemptUsed = false;
let answerMarker = null;
let answerLine = null;
let oblastBounds = null;
let score = 0;
let streak = 0;
let radiusCircle = null;
let placeMode = 'all'; // all | city | town | village

const HIT_RADIUS_KM = 5; // можно менять

fetch('./chernihiv_places.geojson')
    .then(res => res.json())
    .then(data => {
        allPlaces = data.features;

        cities = allPlaces.filter(p => p.properties.place === 'city');
        towns = allPlaces.filter(p => p.properties.place === 'town');
        villages = allPlaces.filter(p =>
            p.properties.place === 'village' ||
            p.properties.place === 'hamlet'
        );

        console.log('Города:', cities.length);
        console.log('ПГТ:', towns.length);
        console.log('Сёла:', villages.length);

        startNewRound();
    });

let currentTarget = null;

function startNewRound() {
    if (currentMarker) {
        map.removeLayer(currentMarker);
        currentMarker = null;
    }
    if (answerMarker) {
        map.removeLayer(answerMarker);
        answerMarker = null;
    }
    if (answerLine) {
        map.removeLayer(answerLine);
        answerLine = null;
    }
    if (radiusCircle) {
        map.removeLayer(radiusCircle);
        radiusCircle = null;
    }

    attemptUsed = false;

    const place = randomPlace();

    currentTarget = {
        name: place.properties.name,
        lat: place.geometry.coordinates[1],
        lng: place.geometry.coordinates[0]
    };

    document.getElementById('task').innerText =
        'Найди: ' + currentTarget.name;

    document.getElementById('result').innerText =
        'Одна попытка';
}



document.getElementById('next').onclick = () => {
    startNewRound();

    // вернуть камеру к области
    if (oblastBounds) {
        map.fitBounds(oblastBounds, {
            animate: true,
            duration: 0.8
        });
    }
};



fetch('./chernihiv.geojson')
    .then(res => res.json())
    .then(data => {

        geom = data.features[0].geometry;

        const oblastLayer = L.geoJSON(data, {
            style: {
                color: '#000',
                weight: 2,
                fillOpacity: 0
            }
        }).addTo(map);

        oblastBounds = oblastLayer.getBounds();

        map.fitBounds(oblastBounds);
        map.setMaxBounds(oblastBounds);

        // --- МАСКА ---
        map.createPane('maskPane');
        map.getPane('maskPane').style.zIndex = 450;

        const world = [
            [-90, -180],
            [-90, 180],
            [90, 180],
            [90, -180]
        ];

        // ❗ БЕРЁМ ТОЛЬКО ВНЕШНИЙ КОНТУР
        const outerRing = swapLatLng(geom.coordinates[0]);
        oblastPolygon = outerRing;

        const mask = L.polygon([world, outerRing], {
            pane: 'maskPane',
            fillColor: '#000',
            fillOpacity: 1,
            stroke: false
        }).addTo(map);
    });

function pointInPolygon(point, polygon) {
    const x = point.lat;
    const y = point.lng;

    let inside = false;

    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const xi = polygon[i][0], yi = polygon[i][1];
        const xj = polygon[j][0], yj = polygon[j][1];

        const intersect =
            ((yi > y) !== (yj > y)) &&
            (x < (xj - xi) * (y - yi) / (yj - yi) + xi);

        if (intersect) inside = !inside;
    }

    return inside;
}

function swapLatLng(coords) {
    return coords.map(p => [p[1], p[0]]);
}


map.on('click', function (e) {
    if (attemptUsed) return;
    if (!pointInPolygon(e.latlng, oblastPolygon)) return;

    attemptUsed = true;

    // маркер игрока
    currentMarker = L.circleMarker(e.latlng, {
        radius: 6,
        color: 'red',
        fillOpacity: 0.8
    }).addTo(map);

    const playerPoint = {
        lat: e.latlng.lat,
        lng: e.latlng.lng
    };

    const dist = distanceKm(playerPoint, currentTarget);

    if (dist <= HIT_RADIUS_KM) {
        // ✅ ПОПАЛ
        score += 10;
        streak += 1;

        document.getElementById('result').innerText =
            `✅ Попал! Ошибка ${dist.toFixed(2)} км`;

    } else {
        // ❌ ПРОМАХ
        streak = 0;

        document.getElementById('result').innerText =
            `❌ Промах! Ошибка ${dist.toFixed(2)} км`;
    }

    // обновляем UI
        document.getElementById('score').innerText = 'Очки: ' + score;
        document.getElementById('streak').innerText = 'Серия: ' + streak;

        const acc = accuracyPercent(dist);

        document.getElementById('result').innerText +=
            ` | Точность: ${acc}%`;

    // показать правильный ответ
        showCorrectAnswer(playerPoint);
});

document.getElementById('mode-all').onclick = () => {
    placeMode = 'all';
    startNewRound();
};

document.getElementById('mode-town').onclick = () => {
    placeMode = 'town';
    startNewRound();
};

document.getElementById('mode-village').onclick = () => {
    placeMode = 'village';
    startNewRound();
};

function showCorrectAnswer(fromPoint) {
    const targetLatLng = {
        lat: currentTarget.lat,
        lng: currentTarget.lng
    };

    radiusCircle = L.circle(
        [currentTarget.lat, currentTarget.lng],
        {
            radius: HIT_RADIUS_KM * 1000,
            color: 'green',
            fillOpacity: 0.05
        }
    ).addTo(map);

    // зелёный маркер правильного места
    answerMarker = L.circleMarker(targetLatLng, {
        radius: 7,
        color: 'green',
        fillOpacity: 0.9
    }).addTo(map)
        .bindPopup(currentTarget.name)
        .openPopup();

    // линия от клика к цели
    answerLine = L.polyline(
        [fromPoint, targetLatLng],
        {
            color: 'orange',
            weight: 3,
            dashArray: '6,4'
        }
    ).addTo(map);

    // приближаем камеру
    map.fitBounds(
        L.latLngBounds([fromPoint, targetLatLng]),
        { padding: [40, 40] }
    );
}



function distanceKm(a, b) {
    const R = 6371;
    const dLat = (b.lat - a.lat) * Math.PI / 180;
    const dLng = (b.lng - a.lng) * Math.PI / 180;

    const lat1 = a.lat * Math.PI / 180;
    const lat2 = b.lat * Math.PI / 180;

    const x =
        Math.sin(dLat / 2) ** 2 +
        Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);

    return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function randomPlace() {
    const arr = getActivePlaces();
    return arr[Math.floor(Math.random() * arr.length)];
}

function accuracyPercent(dist) {
    const max = 50; // км — дальше 0%
    const percent = Math.max(0, 100 - (dist / max) * 100);
    return percent.toFixed(0);
}

function getActivePlaces() {
    if (placeMode === 'city') return cities;
    if (placeMode === 'town') return towns;
    if (placeMode === 'village') return villages;
    return allPlaces;
}
