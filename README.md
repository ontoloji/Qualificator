# Qualificator

Ticari araç test ve kalifikasyon takibi için çok kullanıcılı web MVP.

## Özellikler

- Araç bazlı kayıt: araç adı, proje kodu, şasi numarası, tip ve ekip bilgisi
- Günlük kayıt girişi: tarih, durum, km ve saha notu
- Test listesi: zorunlu ve opsiyonel testlerin takibi
- Karne üretimi: tamamlanma oranı, eksik testler, önemli notlar ve son durum özeti
- Arama ve filtreleme: araç, proje, şasi ve durum bazlı görünüm
- Excel uyumlu dışa/içe aktarma: JSON yedek ve CSV paylaşımı
- Sunucu tabanlı çok kullanıcı: her kullanıcı ayrı veri alanı kullanır

## Çalıştırma

1. `node server.js` ya da `npm start` çalıştırın.
2. Tarayıcıda `http://localhost:3000` adresini açın.
3. Kullanıcı adı girin; her kullanıcı için veri sunucuda ayrı saklanır.
4. Araç ekleyin, günlük kayıt ve testleri doldurun, sonra karneyi üretin.

## İçe / Dışa Aktarma

- JSON yedek, tüm veriyi geri yüklemek için uygundur.
- CSV dışa aktarma, Excel ile açılabilecek özet liste üretir.
- CSV içe aktarma, araç özetlerini mevcut kullanıcıya ekler.
