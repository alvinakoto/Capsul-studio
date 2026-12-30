#Requires -Version 7.4
<#
Relie Studio à Outlook, côté Exchange (v2, sprint 5, étape 3, docs/v2/sprint-5/reglage-outlook.md) : l'application « Capsul
Studio » pourra envoyer des mails depuis les boîtes d'un groupe, « Studio expéditeurs », et rien d'autre. Ni lire une boîte, ni
envoyer depuis une boîte hors du groupe : c'est Exchange qui le refuse, pas Studio.

  pwsh scripts/regler-outlook.ps1                règle, ou change la liste des boîtes
  pwsh scripts/regler-outlook.ps1 -Retirer       défait tout

Il pose les questions qui manquent, montre l'état et ce qu'il va changer, puis attend « oui ». Relancé, il reprend où il en
était. Aucun mot de passe : Microsoft ouvre sa page de connexion dans le navigateur (compte administrateur Exchange).

Une seule fois avant : installer PowerShell 7.6 (paquet « osx » de Microsoft), puis, dans pwsh,
  Install-Module ExchangeOnlineManagement -Scope CurrentUser

Ne jamais donner l'autorisation Mail.Send à l'application dans Entra : elle s'ajouterait au rôle posé ici, et vaudrait pour toutes
les boîtes de la société. Essais sans Exchange : test/regler-outlook.ps1.
#>
[CmdletBinding()]
param(
  # Toutes les boîtes qui envoient depuis Studio, séparées par des virgules : la liste remplace celle du groupe
  [string[]] $Boites,
  # Entra, Applications d'entreprise, « Capsul Studio » : ID d'application et ID de l'objet (pas ceux des inscriptions d'applications)
  [string] $AppId,
  [string] $ObjectId,
  [switch] $Retirer
)
Set-StrictMode -Version 3
$ErrorActionPreference = 'Stop'
# Les commandes d'Exchange vivent dans un module, qui ne lit pas la ligne du dessus : sans ceci, une erreur passerait inaperçue
$PSDefaultParameterValues = @{ '*:ErrorAction' = 'Stop' }

$Application = 'Capsul Studio'
$Groupe = 'Studio expéditeurs'
$Alias = 'studio-expediteurs'
$Attribution = 'Capsul Studio, envoi de mails'
$Role = 'Application Mail.Send'

function Titre($texte) { Write-Host "`n$texte" -ForegroundColor Cyan }
function Bon($texte) { Write-Host "  ✓ $texte" -ForegroundColor Green }
function Mauvais($texte) { Write-Host "  ✗ $texte" -ForegroundColor Red }
function Info($texte) { Write-Host "  $texte" }
# Objet absent : rien, au lieu de l'erreur d'Exchange
function Chercher([scriptblock] $commande) { try { & $commande } catch { if ("$_" -match "couldn't be found|introuvable|not found|n'a pas pu être trouv") { $null } else { throw } } }
function Accepter($question) { (Read-Host "`n$question Taper oui").Trim().ToLowerInvariant() -eq 'oui' }

# ─── Connexion ───────────────────────────────────────────────────────────────

if (-not (Get-Command Connect-ExchangeOnline -ErrorAction SilentlyContinue)) {
  Write-Host 'Il manque le module de Microsoft. Taper : Install-Module ExchangeOnlineManagement -Scope CurrentUser' -ForegroundColor Red
  exit 1
}
if (-not (Get-ConnectionInformation | Where-Object State -eq 'Connected')) {
  Write-Host 'Connexion à Exchange : votre navigateur s''ouvre, choisissez votre compte administrateur.'
  Connect-ExchangeOnline -ShowBanner:$false
}
$organisation = Get-OrganizationConfig
Titre "Organisation : $($organisation.Name)"

$groupeActuel = Chercher { Get-DistributionGroup -Identity $Alias }
$perimetreActuel = Chercher { Get-ManagementScope -Identity $Groupe }
$attributionActuelle = Chercher { Get-ManagementRoleAssignment -Identity $Attribution }

# ─── Tout défaire ────────────────────────────────────────────────────────────

if ($Retirer) {
  $pointeur = Get-ServicePrincipal | Where-Object DisplayName -eq $Application
  $aRetirer = @(
    if ($attributionActuelle) { "le droit d'envoyer (« $Attribution »)" }
    if ($perimetreActuel) { "le périmètre « $Groupe »" }
    if ($pointeur) { "le lien vers l'application « $Application »" }
    if ($groupeActuel) { "le groupe « $Groupe »" }
  )
  if ($aRetirer.Count -eq 0) { Info 'Rien à retirer : Exchange ne connaît pas Studio.'; exit 0 }
  Info "À retirer : $($aRetirer -join ', ')."
  Info 'Microsoft met jusqu''à deux heures à en tenir compte. Pour arrêter les envois tout de suite : retirer MAILS_OUTLOOK dans Vercel.'
  if (-not (Accepter 'Plus aucun mail ne partira de Studio. Retirer ?')) { Info 'Rien n''est changé.'; exit 0 }
  if ($attributionActuelle) { Remove-ManagementRoleAssignment -Identity $Attribution -Confirm:$false; Bon 'droit retiré' }
  if ($perimetreActuel) { Remove-ManagementScope -Identity $Groupe -Confirm:$false; Bon 'périmètre retiré' }
  foreach ($p in $pointeur) { Remove-ServicePrincipal -Identity $p.ObjectId -Confirm:$false; Bon 'lien retiré' }
  if ($groupeActuel) { Remove-DistributionGroup -Identity $Alias -Confirm:$false -BypassSecurityGroupManagerCheck; Bon 'groupe retiré' }
  Info "Reste à faire à la main : supprimer l'application « $Application » dans Entra, et la variable MAILS_OUTLOOK dans Vercel."
  exit 0
}

# ─── Ce qu'il faut savoir ────────────────────────────────────────────────────

$guid = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
Titre "Application « $Application »"
if (-not $AppId) { $AppId = Read-Host "  ID d'application (Entra, Applications d'entreprise, $Application)" }
if (-not $ObjectId) { $ObjectId = Read-Host "  ID de l'objet (sur la même page)" }
$AppId, $ObjectId = $AppId.Trim().ToLowerInvariant(), $ObjectId.Trim().ToLowerInvariant()
if ($AppId -notmatch $guid -or $ObjectId -notmatch $guid) { Mauvais 'Un identifiant est mal copié : 36 caractères, comme 71487acd-ec93-476d-bd0e-6c8b31831053.'; exit 1 }
if ($AppId -eq $ObjectId) { Mauvais 'Les deux identifiants sont les mêmes : ce sont deux lignes différentes de la page.'; exit 1 }

Titre 'Boîtes'
if (-not $Boites) { $Boites = Read-Host '  Toutes les boîtes qui envoient depuis Studio, séparées par des virgules' }
$adresses = @($Boites -split '[,;\s]+' | Where-Object { $_ } | Sort-Object -Unique)
if ($adresses.Count -eq 0) { Mauvais 'Aucune boîte.'; exit 1 }
$trouvees = @()
$aCorriger = $false
foreach ($a in $adresses) {
  $b = Chercher { Get-Mailbox -Identity $a }
  if (-not $b) { Mauvais "$a : aucune boîte à cette adresse"; $aCorriger = $true; continue }
  if ($b.RecipientTypeDetails -ne 'UserMailbox') { Mauvais "$a : pas la boîte d'une personne ($($b.RecipientTypeDetails))"; $aCorriger = $true; continue }
  $trouvees += $b
  # Studio envoie avec l'adresse du compte : elle doit être le nom de connexion Microsoft de la boîte
  if ("$($b.UserPrincipalName)" -ieq $a) { Bon "$a" } else { Mauvais "$a : son nom de connexion Microsoft est $($b.UserPrincipalName). Mettre cette adresse dans son compte Studio, ou changer son nom de connexion"; $aCorriger = $true }
}
if ($aCorriger) { Info 'Rien n''est changé. Corriger, puis relancer.'; exit 1 }

# ─── Ce qui va changer ───────────────────────────────────────────────────────

$pointeur = Get-ServicePrincipal | Where-Object { "$($_.AppId)" -ieq $AppId }
# Un premier essai avec un mauvais ID de l'objet a pu rester : le lien se refait, et le droit posé dessus avec lui
$aRefaire = $pointeur -and "$($pointeur.ObjectId)" -ine $ObjectId
$membres = @(if ($groupeActuel) { Get-DistributionGroupMember -Identity $Alias -ResultSize Unlimited })
$nouvelles = @($trouvees | Where-Object { "$($_.PrimarySmtpAddress)" -notin @($membres | ForEach-Object { "$($_.PrimarySmtpAddress)" }) })
$sortantes = @($membres | Where-Object { "$($_.PrimarySmtpAddress)" -notin @($trouvees | ForEach-Object { "$($_.PrimarySmtpAddress)" }) })
$aFaire = @(
  if ($organisation.IsDehydrated) { "autoriser les réglages personnalisés de l'organisation (une seule fois, sans effet visible)" }
  if (-not $groupeActuel) { "créer le groupe « $Groupe », caché du carnet d'adresses" }
  foreach ($b in $nouvelles) { "ajouter $($b.PrimarySmtpAddress) au groupe" }
  foreach ($m in $sortantes) { "retirer $($m.PrimarySmtpAddress) du groupe" }
  if ($groupeActuel -and -not $groupeActuel.HiddenFromAddressListsEnabled) { "cacher le groupe du carnet d'adresses" }
  if (-not $pointeur) { "relier l'application « $Application »" }
  if ($aRefaire) { "refaire le lien vers l'application : l'ID de l'objet n'est pas le bon ($($pointeur.ObjectId))" }
  if (-not $perimetreActuel) { "créer le périmètre « $Groupe » : les boîtes du groupe" }
  if (-not $attributionActuelle -or $aRefaire) { "donner à l'application le droit d'envoyer depuis ce périmètre, et rien d'autre" }
)
Titre 'À faire'
if ($aFaire.Count -eq 0) { Info 'Rien : tout est déjà en place.' }
else {
  $aFaire | ForEach-Object { Info "- $_" }
  if (-not (Accepter 'Appliquer ?')) { Info 'Rien n''est changé.'; exit 0 }
  try {
    if ($organisation.IsDehydrated) { Enable-OrganizationCustomization; Bon 'réglages personnalisés autorisés' }
    if (-not $groupeActuel) {
      $groupeActuel = New-DistributionGroup -Name $Groupe -Alias $Alias -Type Security -MemberJoinRestriction Closed -MemberDepartRestriction Closed -Members @($trouvees.PrimarySmtpAddress)
      Bon 'groupe créé'
    }
    elseif ($nouvelles.Count + $sortantes.Count -gt 0) {
      Update-DistributionGroupMember -Identity $Alias -Members @($trouvees.PrimarySmtpAddress) -Confirm:$false -BypassSecurityGroupManagerCheck
      Bon 'groupe à jour'
    }
    if (-not $groupeActuel.HiddenFromAddressListsEnabled) { Set-DistributionGroup -Identity $Alias -HiddenFromAddressListsEnabled $true -BypassSecurityGroupManagerCheck; Bon 'groupe caché' }
    if ($aRefaire) {
      if ($attributionActuelle) { Remove-ManagementRoleAssignment -Identity $Attribution -Confirm:$false; $attributionActuelle = $null }
      Remove-ServicePrincipal -Identity $pointeur.ObjectId -Confirm:$false; $pointeur = $null
      Bon 'ancien lien retiré'
    }
    if (-not $pointeur) { New-ServicePrincipal -AppId $AppId -ObjectId $ObjectId -DisplayName $Application | Out-Null; Bon 'application reliée' }
    if (-not $perimetreActuel) { New-ManagementScope -Name $Groupe -RecipientRestrictionFilter "MemberOfGroup -eq '$($groupeActuel.DistinguishedName)'" | Out-Null; Bon 'périmètre créé' }
    if (-not $attributionActuelle) { New-ManagementRoleAssignment -Name $Attribution -Role $Role -App $ObjectId -CustomResourceScope $Groupe | Out-Null; Bon 'droit donné' }
  }
  catch {
    Mauvais "$_"
    if ("$_" -match 'OrganizationCustomization') { Info 'Microsoft prépare encore les réglages personnalisés de l''organisation : attendre une heure, puis relancer. Le script reprendra où il en est.' }
    else { Info 'Ce qui est déjà fait est gardé. Relancer le script reprend où il en est ; sinon, envoyer ce message rouge à Claude.' }
    exit 1
  }
}

# ─── Contrôle ────────────────────────────────────────────────────────────────

Titre 'Contrôle'
$ecarts = 0
$droits = @(Test-ServicePrincipalAuthorization -Identity $AppId)
if ($droits.Count -eq 1 -and $droits[0].RoleName -eq $Role -and "$($droits[0].AllowedResourceScope)" -eq $Groupe) { Bon "un seul droit : envoyer, depuis les boîtes de « $Groupe »" }
else { $ecarts++; Mauvais "droits inattendus : $(($droits | ForEach-Object { "$($_.RoleName) sur $($_.AllowedResourceScope)" }) -join ' ; ')" }
$dansLePerimetre = { param($boite) $d = @(Test-ServicePrincipalAuthorization -Identity $AppId -Resource $boite | Where-Object RoleName -eq $Role); $d.Count -gt 0 -and "$($d[0].InScope)" -eq 'True' }
foreach ($b in $trouvees) {
  if (& $dansLePerimetre $b.UserPrincipalName) { Bon "$($b.UserPrincipalName) : peut envoyer" } else { $ecarts++; Mauvais "$($b.UserPrincipalName) : refusée" }
}
$dehors = Get-Mailbox -ResultSize 50 -RecipientTypeDetails UserMailbox -WarningAction SilentlyContinue | Where-Object { $_.UserPrincipalName -notin @($trouvees.UserPrincipalName) } | Select-Object -First 1
if (-not $dehors) { Info 'Toutes les boîtes de la société sont dans le groupe : pas de boîte à refuser.' }
elseif (& $dansLePerimetre $dehors.UserPrincipalName) { $ecarts++; Mauvais "$($dehors.UserPrincipalName), hors du groupe, serait acceptée" }
else { Bon "$($dehors.UserPrincipalName), hors du groupe : refusée" }

if ($ecarts -gt 0) {
  Titre "$ecarts écart(s). Ne pas ouvrir l'envoi."
  Info 'Si le groupe ou le droit viennent d''être créés, attendre cinq minutes et relancer : Microsoft recopie encore. Sinon, envoyer ce qui s''affiche à Claude.'
  exit 1
}
Titre 'Tout est en place.'
Info 'Microsoft met 30 minutes à 2 heures à en tenir compte. Ensuite : un mail d''essai (guide, étape 5).'
