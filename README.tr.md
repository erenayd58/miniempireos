<div align="center">

<img src="branding/logo.svg" alt="MiniEmpireOS logosu" width="96" />

# MiniEmpireOS

**Build your own AI empire.**

Yapay zekâ ajanlarınız için açık kaynaklı, yaşayan 3D ofis. Ajan ekibini bir şirket gibi yönetin ve canlı 3D ofiste çalışırken izleyin.

Kendi organizasyonunuzu tasarlayın, her ajana rol, istem (prompt), model ve yetki verin, işi bir panodan yönetin. [Claude Code](https://claude.com/claude-code) için geliştirildi.

[English](README.md) · [Türkçe](README.tr.md) · **[Canlı demoyu deneyin](https://erenayd58.github.io/miniempireos/)** (kurulumsuz) · [40 saniyelik turu izleyin](https://github.com/erenayd58/miniempireos/releases/download/v0.1.0/miniempireos-tour.webm)

![3D ofis](docs/media/office.gif)

</div>

## Nedir?

MiniEmpireOS, Claude Code alt ajanlarını görebileceğiniz ve yönlendirebileceğiniz bir ekibe dönüştürür:

- **Kendi organizasyonunuz.** Ajan ve departman ekleyin, silin; rol, sistem istemi, model, çaba düzeyi ve araç yetkilerini tarayıcıdan düzenleyin. Hiçbir şey koda gömülü değil.
- **Canlı 3D ofis.** Ajanlar masalarına yürür, yazar, toplantı yapar, birbirine mesaj gönderir. Her hareket gerçek bir olaydan gelir; hazır animasyon yoktur.
- **Pano.** Görev panosu, karar kutusu, ekip sohbeti, kurul odası, araştırma, teslimler, token kullanımı ve geçmiş oynatma.
- **Şablonlar.** Yazılım ekibi, araştırma laboratuvarı, içerik ajansı, tek kişilik yapıcı veya girişim stüdyosu ile başlayın.
- **Ajanları güvenle paylaşın.** Tek bir ajanı ya da tüm ekibi JSON dosyası olarak dışa aktarın; içe aktarmalar kaydedilmeden önce önizlenir ve doğrulanır.
- **Demo modu.** Claude Code ve API anahtarı olmadan bütün arayüzü deneyin. Demo açıkça etiketlenir ve hiçbir şey yazamaz.
- **İngilizce ve Türkçe** arayüz; yeni dil eklemek kolaydır.

![Pano](docs/media/dashboard.png)

## Hızlı başlangıç

[Node.js 24 veya üstü](https://nodejs.org) ve [Claude Code](https://claude.com/claude-code) gerekir. Demo modu için yalnızca Node yeterlidir.

```bash
git clone https://github.com/erenayd58/miniempireos.git
cd miniempireos
npm start
```

Bu tek komut bağımlılıkları kurar, ilk çalıştırmada hangi şablonu istediğinizi sorar, arayüzü derler ve http://localhost:4317 adresini açar. Windows'ta `start.cmd` dosyasına çift tıklayabilir, macOS ve Linux'ta `./start.sh` çalıştırabilirsiniz. 4317 portu doluysa (örneğin başka bir MiniEmpireOS çalışıyorsa) bir sonraki boş port kullanılır ve ekrana yazılır; kendiniz seçmek için `AGENT_OFFICE_PORT` ayarlayın.

Ardından aynı klasörde Claude Code'u başlatın:

```bash
claude
```

Projenin hook'ları `.claude/settings.json` içinde hazırdır; lider ajanın ve alt ajanlarının yaptıkları ofiste görünür. Lidere bir iş verin ("... için bir açılış sayfası planla") ve ekibin çalışmasını izleyin. Claude Code olmadan keşfetmek için üst çubuktaki **Demo** düğmesini kullanın.

> 3D ofis önceden üretilmiş olarak depoyla gelir; ilk çalıştırmada üretilecek bir şey yoktur.

## Şablonlar

| Şablon | Ajan | Ne için |
|---|---|---|
| `software-team` | 8 | Yazılım planla, geliştir, test et, incele (varsayılan) |
| `research-lab` | 7 | Bir soruyu araştır, kanıtı doğrula |
| `content-agency` | 7 | İçerik planla, yaz, tasarla, incele |
| `solo-builder` | 5 | Tek kişi, tek proje |
| `venture-studio` | 20 | Yeni ürün fikirlerini araştır, doğrula, geliştir |

```bash
npm run setup -- --list                            # şablonları listele
npm run setup -- --template research-lab           # ilk kurulum
npm run setup -- --force --template solo-builder   # değiştir (dosyalarınız yedeklenir)
```

## Kendinize göre şekillendirin

Panoda **Organizasyon**'u açın. **Ajan ekle** düzenleyiciyi açar: kimlik, sistem istemi (token tahminiyle), model, çaba, araçlar ve karakterin görünümü. Departmanlar, sahibin adı ve iş akışı kuralları (kim inceleyebilir, sahip onayı kapısı, varsayılan değerlendirici, proje klasörleri) **Ayarlar**'dadır.

![Organizasyon şeması](docs/media/team.png)

![Ajan düzenleyici](docs/media/editor.png)

Bir ajana kabuk erişimi (`Bash` veya "tüm araçlar") vermek açık onay ister; çünkü istem artı kabuk, komutları kendiniz çalıştırmakla aynı güçtür.

### Paylaşma ve içe aktarma

Bir ajanı düzenleyicisinden, tüm ekibi Ayarlar'dan **dışa aktarın**. Dosya düz JSON'dur: yalnızca profiller ve istemler; sırlar maskelenir, adınız yer almaz. Organizasyon ekranındaki **İçe aktar** neyin geldiğini, hangi ajanların kabuk erişimi olduğunu ve hangilerinin değiştirileceğini gösterir; siz onaylayana kadar hiçbir şey kaydedilmez.

### Ekip nasıl konuşur?

**Ayarlar → İletişim** bölümünden bir tarz seçersiniz (varsayılan Doğal; Profesyonel, Teknik, Kısa ve öz veya kendi metninizle Özel) ve ajanların hangi dilde yazacağını belirlersiniz (İngilizce veya Türkçe). Arayüz dili Görünüm bölümünden ayrıca seçilir; yönetici de diğer ajanlarla aynı tarza uyar. Her ajanın düzenleyicisinde tek satırlık bir **Konuşma karakteri** vardır; şablonlar her ajan için bir karakterle gelir. Tarz, her ajanın okuduğu `CLAUDE.md` içindeki yönetilen bir bölüme bir kez yazılır; ajan başına tekrar edilmez ve mesajları sonradan yeniden yazan ek model çağrısı yoktur. Tarz yalnızca üslubu değiştirir: izinleri, onayları ve kayıt kurallarını değiştiremez.

Toplantıların ilk turu bağımsızdır: herkes konuşana kadar `meeting show` yalnızca kendi görüşünüzü döndürür; bu yöneticiyi de kapsar ve o zamana kadar katılımcılar birbirine mesaj atamaz. Sonrasında toplantı bir sohbete döner: herkes birbirine adıyla yanıt verir; kişi başı bir üst sınır vardır (varsayılan 6), doldurulması gereken bir kota değildir.

**Ekip Sohbeti** söylenenleri Slack benzeri bir akışta gösterir; bir yanıtın üstünde yanıtlanan mesaj görünür. "Görüşümü kaydettim" gibi bildirimler, tur raporları ve koordinasyon **İşlem günlüğü** sekmesine gider; her satırın ham kaydı açılabilir. **Kurul Odası** önce bağımsız görüşleri, sonra tartışmayı ve kararı gösterir.

## Nasıl çalışır

```
Claude Code ─ hook'lar ─► olay deposu (SQLite) ─► sunucu ─► pano + 3D ofis
        ▲                                                        │
        └────────── sahibin mesajları ve kararları ◄─────────────┘
```

Hook'lar ajanların yaptıklarını olay olarak kaydeder; pano ve ofis bu olayların görünümleridir. Yalnızca kısa özetler saklanır: komut metni, dosya içeriği veya araç çıktısı saklanmaz. Ayrıntılar: [docs/architecture.md](docs/architecture.md) (İngilizce).

## Çekirdeği kütüphane olarak kullanın

`core/` arayüzsüz ve sunucusuz bir pakettir (`@miniempireos/core`): olay deposu, görev ve inceleme kuralları, organizasyon modeli, paketler ve şablonlar. Bkz. [core/README.md](core/README.md).

## Güvenlik

Sunucu yalnızca `127.0.0.1` üzerinde dinler, yazma istekleri siteler arası isteklere karşı korunur ve panodan gelen mesajlar veridir, komut değildir. İsteğe bağlı sahip anahtarı (WebAuthn), makinenizdeki başka süreçlerin taklit edemeyeceği onaylar sağlar. [SECURITY.md](SECURITY.md) ve [docs/owner-approval.md](docs/owner-approval.md) belgelerini okuyun.

## Yol haritası

- v1'de desteklenen çalışma ortamı Claude Code'dur. Bağdaştırıcı sınırı (`hooks/` ve `server/transcripts.ts`) bilerek küçüktür; Codex gibi başka ortamlar eklenebilir.
- Daha fazla dil ve şablon: katkılar memnuniyetle karşılanır.

## Katkı

Bkz. [CONTRIBUTING.md](CONTRIBUTING.md). Bağımlılık lisansları [docs/third-party.md](docs/third-party.md) dosyasındadır. MiniEmpireOS [MIT Lisansı](LICENSE) ile yayımlanır.
