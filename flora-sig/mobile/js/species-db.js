/**
 * FloraSIG — Base de Espécies Arbóreas Brasileiras (Nativas, Cerrado, Mata Atlântica, Amazônia e Arborização Urbana)
 * O usuário pode buscar por nome popular ou científico, ou cadastrar livremente novas espécies em campo.
 */
(function (global) {
  'use strict';

  const SPECIES_LIST = [
    { common: 'Ipê-amarelo', scientific: 'Handroanthus chrysotrichus', family: 'Bignoniaceae' },
    { common: 'Ipê-roxo', scientific: 'Handroanthus impetiginosus', family: 'Bignoniaceae' },
    { common: 'Ipê-branco', scientific: 'Tabebuia roseoalba', family: 'Bignoniaceae' },
    { common: 'Ipê-rosa', scientific: 'Handroanthus heptaphyllus', family: 'Bignoniaceae' },
    { common: 'Ipê-verde', scientific: 'Cybistax antisyphilitica', family: 'Bignoniaceae' },
    { common: 'Ipê-do-cerrado', scientific: 'Handroanthus ochraceus', family: 'Bignoniaceae' },
    { common: 'Pau-d\'arco-amarelo', scientific: 'Handroanthus serratifolius', family: 'Bignoniaceae' },
    { common: 'Oiti', scientific: 'Moquilea tomentosa', family: 'Chrysobalanaceae' },
    { common: 'Sibipiruna', scientific: 'Cenostigma pluviosum', family: 'Fabaceae' },
    { common: 'Pau-brasil', scientific: 'Paubrasilia echinata', family: 'Fabaceae' },
    { common: 'Pau-ferro', scientific: 'Libidibia ferrea', family: 'Fabaceae' },
    { common: 'Flamboyant', scientific: 'Delonix regia', family: 'Fabaceae' },
    { common: 'Chuva-de-ouro', scientific: 'Cassia fistula', family: 'Fabaceae' },
    { common: 'Cássia-rosa', scientific: 'Cassia grandis', family: 'Fabaceae' },
    { common: 'Acácia-amarela', scientific: 'Senna siamea', family: 'Fabaceae' },
    { common: 'Pata-de-vaca', scientific: 'Bauhinia forficata', family: 'Fabaceae' },
    { common: 'Pata-de-vaca-roxa', scientific: 'Bauhinia variegata', family: 'Fabaceae' },
    { common: 'Jatobá', scientific: 'Hymenaea courbaril', family: 'Fabaceae' },
    { common: 'Jatobá-do-cerrado', scientific: 'Hymenaea stigonocarpa', family: 'Fabaceae' },
    { common: 'Angico-branco', scientific: 'Anadenanthera colubrina', family: 'Fabaceae' },
    { common: 'Angico-vermelho', scientific: 'Anadenanthera peregrina', family: 'Fabaceae' },
    { common: 'Aroeira-pimenteira', scientific: 'Schinus terebinthifolia', family: 'Anacardiaceae' },
    { common: 'Aroeira-do-sertão', scientific: 'Myracrodruon urundeuva', family: 'Anacardiaceae' },
    { common: 'Mangueira', scientific: 'Mangifera indica', family: 'Anacardiaceae' },
    { common: 'Cajueiro', scientific: 'Anacardium occidentale', family: 'Anacardiaceae' },
    { common: 'Cajá-manga', scientific: 'Spondias dulcis', family: 'Anacardiaceae' },
    { common: 'Cajazeira', scientific: 'Spondias mombin', family: 'Anacardiaceae' },
    { common: 'Pequizeiro', scientific: 'Caryocar brasiliense', family: 'Caryocaraceae' },
    { common: 'Baru', scientific: 'Dipteryx alata', family: 'Fabaceae' },
    { common: 'Copaíba', scientific: 'Copaifera langsdorffii', family: 'Fabaceae' },
    { common: 'Sucupira-branca', scientific: 'Pterodon emarginatus', family: 'Fabaceae' },
    { common: 'Sucupira-preta', scientific: 'Bowdichia virgilioides', family: 'Fabaceae' },
    { common: 'Tamboril / Orelha-de-negro', scientific: 'Enterolobium contortisiliquum', family: 'Fabaceae' },
    { common: 'Ingá-cipó', scientific: 'Inga edulis', family: 'Fabaceae' },
    { common: 'Ingá-feijão', scientific: 'Inga marginata', family: 'Fabaceae' },
    { common: 'Ingá-bravo', scientific: 'Inga vera', family: 'Fabaceae' },
    { common: 'Faveira', scientific: 'Parkia pendula', family: 'Fabaceae' },
    { common: 'Guapuruvu', scientific: 'Schizolobium parahyba', family: 'Fabaceae' },
    { common: 'Pau-fava', scientific: 'Senna macranthera', family: 'Fabaceae' },
    { common: 'Sombreiro', scientific: 'Clitoria fairchildiana', family: 'Fabaceae' },
    { common: 'Tamarindo', scientific: 'Tamarindus indica', family: 'Fabaceae' },
    { common: 'Leucena', scientific: 'Leucaena leucocephala', family: 'Fabaceae' },
    { common: 'Fícus-benjamina', scientific: 'Ficus benjamina', family: 'Moraceae' },
    { common: 'Figueira-brava / Gameleira', scientific: 'Ficus insipida', family: 'Moraceae' },
    { common: 'Jaqueira', scientific: 'Artocarpus heterophyllus', family: 'Moraceae' },
    { common: 'Amoreira', scientific: 'Morus nigra', family: 'Moraceae' },
    { common: 'Sete-copas / Chapéu-de-sol', scientific: 'Terminalia catappa', family: 'Combretaceae' },
    { common: 'Capitão-do-campo', scientific: 'Terminalia argentea', family: 'Combretaceae' },
    { common: 'Resedá', scientific: 'Lagerstroemia indica', family: 'Lythraceae' },
    { common: 'Resedá-gigante', scientific: 'Lagerstroemia speciosa', family: 'Lythraceae' },
    { common: 'Quaresmeira', scientific: 'Pleroma granulosum', family: 'Melastomataceae' },
    { common: 'Manacá-da-serra', scientific: 'Pleroma mutabile', family: 'Melastomataceae' },
    { common: 'Paineira-rosa', scientific: 'Ceiba speciosa', family: 'Malvaceae' },
    { common: 'Barriguda', scientific: 'Ceiba glaziovii', family: 'Malvaceae' },
    { common: 'Mutamba', scientific: 'Guazuma ulmifolia', family: 'Malvaceae' },
    { common: 'Açoita-cavalo', scientific: 'Luehea divaricata', family: 'Malvaceae' },
    { common: 'Embaúba', scientific: 'Cecropia pachystachya', family: 'Urticaceae' },
    { common: 'Jacarandá-mimoso', scientific: 'Jacaranda mimosifolia', family: 'Bignoniaceae' },
    { common: 'Caroba', scientific: 'Jacaranda cuspidifolia', family: 'Bignoniaceae' },
    { common: 'Espatódea', scientific: 'Spathodea campanulata', family: 'Bignoniaceae' },
    { common: 'Nim-indiano', scientific: 'Azadirachta indica', family: 'Meliaceae' },
    { common: 'Cedro-rosa', scientific: 'Cedrela fissilis', family: 'Meliaceae' },
    { common: 'Mogno-brasileiro', scientific: 'Swietenia macrophylla', family: 'Meliaceae' },
    { common: 'Cinamomo / Santa-bárbara', scientific: 'Melia azedarach', family: 'Meliaceae' },
    { common: 'Jenipapo', scientific: 'Genipa americana', family: 'Rubiaceae' },
    { common: 'Lixeira / Sambaíba', scientific: 'Curatella americana', family: 'Dilleniaceae' },
    { common: 'Pau-terra-grande', scientific: 'Qualea grandiflora', family: 'Vochysiaceae' },
    { common: 'Pau-terra-folha-larga', scientific: 'Qualea parviflora', family: 'Vochysiaceae' },
    { common: 'Cambará', scientific: 'Vochysia divergens', family: 'Vochysiaceae' },
    { common: 'Goiabeira', scientific: 'Psidium guajava', family: 'Myrtaceae' },
    { common: 'Pitangueira', scientific: 'Eugenia uniflora', family: 'Myrtaceae' },
    { common: 'Jamelão', scientific: 'Syzygium cumini', family: 'Myrtaceae' },
    { common: 'Jambo-vermelho', scientific: 'Syzygium malaccense', family: 'Myrtaceae' },
    { common: 'Jabuticabeira', scientific: 'Plinia cauliflora', family: 'Myrtaceae' },
    { common: 'Eucalipto', scientific: 'Eucalyptus spp.', family: 'Myrtaceae' },
    { common: 'Palmeira-imperial', scientific: 'Roystonea oleracea', family: 'Arecaceae' },
    { common: 'Coqueiro', scientific: 'Cocos nucifera', family: 'Arecaceae' },
    { common: 'Bocaiúva / Macaúba', scientific: 'Acrocomia aculeata', family: 'Arecaceae' },
    { common: 'Babaçu', scientific: 'Attalea speciosa', family: 'Arecaceae' },
    { common: 'Buriti', scientific: 'Mauritia flexuosa', family: 'Arecaceae' },
    { common: 'Jerivá', scientific: 'Syagrus romanzoffiana', family: 'Arecaceae' },
    { common: 'Guariroba', scientific: 'Syagrus oleracea', family: 'Arecaceae' },
    { common: 'Abacateiro', scientific: 'Persea americana', family: 'Lauraceae' },
    { common: 'Canela', scientific: 'Ocotea spp.', family: 'Lauraceae' },
    { common: 'Limoeiro / Citros', scientific: 'Citrus spp.', family: 'Rutaceae' },
    { common: 'Aceroleira', scientific: 'Malpighia emarginata', family: 'Malpighiaceae' },
    { common: 'Murici', scientific: 'Byrsonima crassifolia', family: 'Malpighiaceae' },
    { common: 'Não identificada (Indeterminada)', scientific: 'Indeterminada sp.', family: 'Indeterminada' }
  ];

  const HEALTH_OPTIONS = [
    'Bom',
    'Regular',
    'Ruim',
    'Senescente / Declínio',
    'Morta em pé',
    'Oca / Cavidade no tronco',
    'Ataque de pragas / Cupins / Fungos',
    'Inclinada / Risco de queda',
    'Conflito com rede elétrica / Calçada'
  ];

  function normalizeText(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function searchSpecies(query, customList) {
    const q = normalizeText(query).trim();
    const all = (customList || []).concat(SPECIES_LIST);
    if (!q) return all.slice(0, 15);
    return all
      .filter(s =>
        normalizeText(s.common).includes(q)
        || normalizeText(s.scientific).includes(q)
        || normalizeText(s.family).includes(q)
      )
      .slice(0, 20);
  }

  global.FloraSpecies = {
    SPECIES_LIST,
    HEALTH_OPTIONS,
    searchSpecies,
    normalizeText
  };
})(typeof window !== 'undefined' ? window : globalThis);
