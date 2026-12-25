/**
 * Passwords attackers try first (#327, L9). Kept here on purpose: no password ever leaves the server
 * to be checked. Compared in lower case; every entry is at least 8 characters, the shortest allowed.
 */
const COMMON_PASSWORDS = new Set(`
12345678 123456789 1234567890 0123456789 9876543210 987654321 87654321 11111111 00000000 88888888 12341234
12344321 11223344 1122334455 123123123 123321123 121212121 12121212 123454321 147258369 159357159 789456123
741852963 963852741 147852369 951753852 1qaz2wsx 1q2w3e4r 1q2w3e4r5t 1q2w3e4r5t6y zaq12wsx zaq1zaq1 qazwsxedc
qazwsx123 qwertyuiop qwertyui qwerty123 qwerty1234 qwerty12345 qwerty123456 qwertyqwerty 123qweasd 123qweasdzxc
qweasdzxc qweasd123 asdfghjkl asdfghjk asdfasdf asdf1234 asdfqwer zxcvbnm1 zxcvbnm123 zxcvbnmm zxcvbnm, 1234qwer
qwer1234 abcd1234 abcdefgh abcdefg1 abcdef123 abc12345 abc123456 abcabcabc aa123456 aa12345678 a1234567 a12345678
a123456789 a1b2c3d4 a1b2c3d4e5 q1w2e3r4 q1w2e3r4t5 1a2b3c4d password password1 password12 password123 password1234
password! passw0rd p@ssw0rd p@ssword pa$$w0rd pa$$word passwort motdepasse contrasena iloveyou iloveyou1
iloveyou2 iloveyou! ilovegod iloveu123 trustno1 sunshine sunshine1 princess princess1 football football1 baseball
baseball1 basketball superman superman1 spiderman batman123 starwars starwars1 pokemon1 pokemon123 whatever whatever1
jennifer michelle jordan23 michael1 charlie1 jessica1 ashley123 samantha danielle christian christopher alexander
alexandra nicholas benjamin jonathan elizabeth stephanie victoria isabella gabriel1 fernando patricia computer
computer1 internet internet1 samsung1 samsung123 microsoft windows10 windows11 linkedin facebook facebook1 google123
instagram blink182 metallica liverpool liverpool1 chelsea1 arsenal1 barcelona realmadrid manchester juventus
corvette mustang1 mercedes ferrari1 porsche1 yamaha123 harley123 hotmail1 yahoo123 gmail123 dragon123 monkey123
shadow123 master123 letmein1 letmein123 letmein! welcome1 welcome12 welcome123 welcome1! welcome! changeme changeme1
changeme123 change123 changeit default1 default123 admin123 admin1234 admin12345 admin123456 adminadmin administrator
administrator1 admin@123 admin!@# root1234 rootroot toor1234 user1234 user12345 userpass guest123 guest1234 test1234
test12345 testtest testing1 testing123 tester123 temp1234 temporary temppass demo1234 demodemo sample123 example1
secret123 secret1234 mysecret supersecret password123! password1! password@123 p@ssw0rd1 p@ssw0rd123 passw0rd1
passw0rd123 qwerty1! qwerty123! abc123!@# 1234abcd 12345abc 123456ab 12345qwert 123456qwerty 123abc123 123456abc
123456aa 123456789a 1234567a 12345678a 123456a@ 66666666 77777777 99999999 55555555 44444444 33333333 22222222
11112222 12131415 10203040 102030405 20202020 19871987 19901990 20002000 20202021 11235813 31415926 31415926535
3141592653 112233445566 1111111111 0000000000 1234554321 1234567891 12345678910 123456789123 0987654321 098765432
1234567899 0912345678 09123456789 07701234567 07801234567 02112345678 allahakbar bismillah bismillah1 alhamdulillah
muhammad mohammad mohammad1 mohammed ahmed123 mahmoud1 ali12345 hassan123 hussein1 hossein1 hosein123 mohsen123
reza1234 maryam123 fatemeh1 fatima123 zahra123 sara1234 iran1234 iran2020 iranian1 tehran123 baghdad1 baghdad123
iraq1234 iraq2020 perspolis perspolis1 esteghlal esteghlal1 salam123 salamsalam khoshgel asheghetam doostetdaram
habibi123 habibti1 marhaba1 sexsexsex fuckyou1 fuckyou2 fuckyou! asshole1 biteme123 killer123 hunter123 hunter22
ranger123 soccer123 hockey123 tigger123 buster123 cookie123 pepper123 ginger123 summer123 winter123 spring123
autumn123 january1 february september november december monday123 friday123 chocolate butterfly strawberry blueberry
pineapple cheesecake snowball sweetheart babygirl1 lovelove loveyou1 lovely123 forever1 friends1 family123 mother123
father123 brother1 freedom1 america1 england1 canada123 germany1 australia brooklyn newyork1 california hollywood
rainbow1 diamond1 crystal1 phoenix1 thunder1 cheyenne midnight mountain midnight1 butterfly1 elephant dolphin1
startrek startrek1 matrix123 ncc1701d gandalf1 slipknot nirvana1 greenday eminem123 beautiful beautiful1 anything
nothing1 something everything access14 access123 accesso1 login123 login1234 system123 oracle123 mysql123 server123
sqlserver postgres postgres1 cisco123 huawei123 tplink123 support1 support123 service1 service123 manager1 manager123
company1 company123 office123 security security1 security123 database appendo1 appendo123 appendo1234 qwe123456
qwe12345 qwe123qwe 123qwe123 123qweqwe qweqweqwe asdasdasd zxczxczxc asd123456 asd12345 zxc123456 1qazxsw2 2wsx3edc
3edc4rfv 1qaz1qaz !qaz2wsx 1qaz@wsx !qaz@wsx zxcasdqwe poiuytrewq mnbvcxz1 lkjhgfdsa qwaszx123 qawsedrf 147896325
789456123a 159753456 357159852 456123789 753951852 852456159 a1a2a3a4 aaaaaaaa abcd12345 abcde12345 abcdef12 qwert12345
`.trim().split(/\s+/));

/** Words a digit or a sign is usually added to: `Welcome2026!`, `P@ssw0rd99`. */
const COMMON_WORDS = new Set(`
password passwd passwort pass admin administrator root user guest test testing tester temp demo default welcome letmein
changeme change login access secret master dragon monkey shadow sunshine princess football baseball superman batman
qwerty qwertyuiop asdfgh asdfghjkl zxcvbn zxcvbnm qazwsx abc abcd abcdef iloveyou love summer winter spring autumn
january february march april june july august september october november december monday friday company office manager
support service server system database oracle appendo iran iraq tehran baghdad mohammad muhammad ahmad ahmed mohsen
`.trim().split(/\s+/));

const LOOKALIKES: Record<string, string> = { '@': 'a', '4': 'a', '3': 'e', '1': 'i', '!': 'i', '0': 'o', $: 's', '5': 's', '7': 't' };

const plainLetters = (value: string): string => value.replace(/[@431!0$57]/g, (char) => LOOKALIKES[char] ?? char);

const isRepeat = (value: string): boolean => /^(.{1,4}?)\1+$/u.test(value);

const isRun = (value: string): boolean => {
  const codes = [...value].map((char) => char.codePointAt(0)!);
  const step = codes[1]! - codes[0]!;
  return Math.abs(step) === 1 && codes.every((code, index) => index === 0 || code - codes[index - 1]! === step);
};

export const isCommonPassword = (password: string): boolean => {
  const value = password.trim().toLowerCase();
  if (COMMON_PASSWORDS.has(value) || isRepeat(value) || isRun(value)) return true;
  const word = /^(.*?\p{L})[^\p{L}]{0,6}$/u.exec(value)?.[1] ?? '';
  return COMMON_WORDS.has(word) || COMMON_WORDS.has(plainLetters(word));
};
