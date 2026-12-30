# Essais de scripts/regler-outlook.ps1 sans Exchange : les commandes de Microsoft sont remplacées par une organisation inventée,
# tenue en mémoire. À lancer avec PowerShell 7, ici dans l'image de Microsoft :
#   docker run --rm -v "$PWD":/depot mcr.microsoft.com/powershell pwsh -NoLogo -File /depot/test/regler-outlook.ps1
Set-StrictMode -Version 3
$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot '../scripts/regler-outlook.ps1'
$APP, $OBJET = '71487acd-ec93-476d-bd0e-6c8b31831053', '6233fba6-0198-4277-892f-9275bf728bcc'

# ─── Exchange inventé ────────────────────────────────────────────────────────
# Comme les vraies commandes, celles-ci n'arrêtent le script sur une erreur que si on le leur demande (-ErrorAction Stop).

function global:Boite($upn, $principale = $upn, $type = 'UserMailbox') { [pscustomobject]@{ UserPrincipalName = $upn; PrimarySmtpAddress = $principale; RecipientTypeDetails = $type; DistinguishedName = "CN=$upn" } }
function global:Neuf { @{ boites = @((Boite 'alvin@exemple.fr'), (Boite 'lucas@exemple.fr'), (Boite 'compta@exemple.fr'), (Boite 'quentin@exemple.onmicrosoft.com' 'quentin@exemple.fr'), (Boite 'accueil@exemple.fr' 'accueil@exemple.fr' 'SharedMailbox')); groupe = $null; membres = @(); pointeurs = @(); perimetre = $null; droits = @(); figee = $false; journal = @(); passees = @(); refus = $null; reponses = [System.Collections.Queue]::new() } }
function global:Erreur($texte, $p) { if ("$($p['ErrorAction'])" -eq 'Stop') { throw $texte }; $global:E.passees += $texte }
function global:Noter($t) { $global:E.journal += $t }
# Vrai : cette écriture est refusée, comme par une organisation jamais personnalisée
function global:Refus($t, $p) { if (-not $global:E.refus -or $t -notlike "$($global:E.refus)*") { return $false }; $global:E.refus = $null; Erreur 'The command you tried to run is not currently allowed in your organization. To run this command, you first need to run the command: Enable-OrganizationCustomization.' $p; $true }
function global:Absent($quoi, $p) { Erreur "The operation couldn't be performed because object '$quoi' couldn't be found on 'SERVEUR'." $p }
function global:Connect-ExchangeOnline { [CmdletBinding()] param([switch] $ShowBanner) Noter 'connexion' }
function global:Get-ConnectionInformation { [CmdletBinding()] param() }
function global:Get-OrganizationConfig { [CmdletBinding()] param() [pscustomobject]@{ Name = 'exemple'; IsDehydrated = $global:E.figee } }
function global:Enable-OrganizationCustomization { [CmdletBinding()] param() Noter 'personnaliser'; $global:E.figee = $false }
function global:Get-Mailbox { [CmdletBinding()] param($Identity, $ResultSize, $RecipientTypeDetails)
  if (-not $Identity) { return $global:E.boites | Where-Object RecipientTypeDetails -eq $RecipientTypeDetails }
  $b = $global:E.boites | Where-Object { $_.UserPrincipalName -eq $Identity -or $_.PrimarySmtpAddress -eq $Identity }; if ($b) { $b } else { Absent $Identity $PSBoundParameters } }
function global:Get-DistributionGroup { [CmdletBinding()] param($Identity) if ($global:E.groupe) { $global:E.groupe } else { Absent $Identity $PSBoundParameters } }
function global:New-DistributionGroup { [CmdletBinding()] param($Name, $Alias, $Type, $MemberJoinRestriction, $MemberDepartRestriction, $Members) Noter "groupe $Alias $Type $MemberJoinRestriction $MemberDepartRestriction"; $global:E.membres = @($Members | ForEach-Object { Get-Mailbox -Identity $_ }); $global:E.groupe = [pscustomobject]@{ Name = $Name; DistinguishedName = "CN=$Name,OU=exemple"; HiddenFromAddressListsEnabled = $false }; $global:E.groupe }
function global:Set-DistributionGroup { [CmdletBinding()] param($Identity, $HiddenFromAddressListsEnabled, [switch] $BypassSecurityGroupManagerCheck) Noter 'cacher'; if (Refus 'cacher' $PSBoundParameters) { return }; $global:E.groupe.HiddenFromAddressListsEnabled = $HiddenFromAddressListsEnabled }
function global:Get-DistributionGroupMember { [CmdletBinding()] param($Identity, $ResultSize) $global:E.membres }
function global:Update-DistributionGroupMember { [CmdletBinding()] param($Identity, $Members, [switch] $Confirm, [switch] $BypassSecurityGroupManagerCheck) Noter "membres $($Members -join ',')"; $global:E.membres = @($Members | ForEach-Object { Get-Mailbox -Identity $_ }) }
function global:Remove-DistributionGroup { [CmdletBinding()] param($Identity, [switch] $Confirm, [switch] $BypassSecurityGroupManagerCheck) Noter "- groupe"; $global:E.groupe = $null; $global:E.membres = @() }
function global:Get-ServicePrincipal { [CmdletBinding()] param() $global:E.pointeurs }
function global:New-ServicePrincipal { [CmdletBinding()] param($AppId, $ObjectId, $DisplayName) Noter "application $AppId $ObjectId"; $p = [pscustomobject]@{ AppId = $AppId; ObjectId = $ObjectId; DisplayName = $DisplayName }; $global:E.pointeurs += $p; $p }
function global:Remove-ServicePrincipal { [CmdletBinding()] param($Identity, [switch] $Confirm) Noter "- application $Identity"; $global:E.pointeurs = @($global:E.pointeurs | Where-Object ObjectId -ne $Identity) }
function global:Get-ManagementScope { [CmdletBinding()] param($Identity) if ($global:E.perimetre) { $global:E.perimetre } else { Absent $Identity $PSBoundParameters } }
function global:New-ManagementScope { [CmdletBinding()] param($Name, $RecipientRestrictionFilter) Noter "périmètre $RecipientRestrictionFilter"; $global:E.perimetre = [pscustomobject]@{ Name = $Name }; $global:E.perimetre }
function global:Remove-ManagementScope { [CmdletBinding()] param($Identity, [switch] $Confirm) if ($global:E.droits.Count) { return Erreur 'périmètre encore utilisé' $PSBoundParameters }; Noter "- périmètre"; $global:E.perimetre = $null }
function global:Get-ManagementRoleAssignment { [CmdletBinding()] param($Identity) $d = $global:E.droits | Where-Object Nom -eq $Identity; if ($d) { $d } else { Absent $Identity $PSBoundParameters } }
function global:New-ManagementRoleAssignment { [CmdletBinding()] param($Name, $Role, $App, $CustomResourceScope) Noter "droit $Role $App $CustomResourceScope"; if (Refus 'droit' $PSBoundParameters) { return }; $d = [pscustomobject]@{ Nom = $Name; RoleName = $Role; AllowedResourceScope = $CustomResourceScope; InScope = 'Not Run' }; $global:E.droits += $d; $d }
function global:Remove-ManagementRoleAssignment { [CmdletBinding()] param($Identity, [switch] $Confirm) Noter "- droit"; $global:E.droits = @($global:E.droits | Where-Object Nom -ne $Identity) }
function global:Test-ServicePrincipalAuthorization { [CmdletBinding()] param($Identity, $Resource)
  foreach ($d in $global:E.droits) { [pscustomobject]@{ RoleName = $d.RoleName; AllowedResourceScope = $d.AllowedResourceScope; InScope = if (-not $Resource) { 'Not Run' } else { "$($d.AllowedResourceScope -eq 'Organization' -or $Resource -in @($global:E.membres.UserPrincipalName))" } } } }
function global:Read-Host { param($Prompt) if ($global:E.reponses.Count -eq 0) { throw "question sans réponse prévue : $Prompt" }; $global:E.reponses.Dequeue() }

# ─── Lancer, vérifier ────────────────────────────────────────────────────────

$verifications = 0; $echecs = 0
function Verifier($libelle, $obtenu, $attendu) { $script:verifications++; $a, $b = ($obtenu | ConvertTo-Json -Compress -Depth 4), ($attendu | ConvertTo-Json -Compress -Depth 4); if ($a -cne $b) { $script:echecs++; Write-Host "❌ $libelle : $a, attendu $b" } }
# Le script sort par « exit » : une portée à lui, dans ce processus
function Lancer([hashtable] $parametres, [string[]] $reponses) { $global:E.journal = @(); $global:E.reponses.Clear(); foreach ($r in $reponses) { $global:E.reponses.Enqueue($r) }; $global:LASTEXITCODE = 0; $sortie = & $script @parametres *>&1 | Out-String; @{ code = $global:LASTEXITCODE; texte = $sortie; journal = @($global:E.journal | Where-Object { $_ -ne 'connexion' }) } }
$tout = @{ AppId = $APP; ObjectId = $OBJET; Boites = 'alvin@exemple.fr, lucas@exemple.fr' }

$global:E = Neuf
$r = Lancer $tout @('non')
Verifier 'Sans « oui », rien ne change' @($r.code, $r.journal.Count, $r.texte.Contains('créer le groupe « Studio expéditeurs »'), $r.texte.Contains('Rien n''est changé.')) @(0, 0, $true, $true)
$r = Lancer $tout @('oui')
Verifier 'Première fois : groupe, application, périmètre, droit, dans cet ordre' $r.journal @('groupe studio-expediteurs Security Closed Closed', 'cacher', "application $APP $OBJET", "périmètre MemberOfGroup -eq 'CN=Studio expéditeurs,OU=exemple'", "droit Application Mail.Send $OBJET Studio expéditeurs")
Verifier '… groupe caché, contrôle au vert, une boîte hors du groupe refusée' @($r.code, $global:E.groupe.HiddenFromAddressListsEnabled, $r.texte.Contains('un seul droit : envoyer'), $r.texte.Contains('compta@exemple.fr, hors du groupe : refusée'), $r.texte.Contains('Tout est en place.')) @(0, $true, $true, $true, $true)
$r = Lancer $tout @()
Verifier 'Relancé : rien à faire, aucune question, contrôle quand même' @($r.code, $r.journal.Count, $r.texte.Contains('tout est déjà en place'), $r.texte.Contains('Tout est en place.')) @(0, 0, $true, $true)
$r = Lancer @{ AppId = $APP; ObjectId = $OBJET; Boites = 'alvin@exemple.fr;compta@exemple.fr' } @('oui')
Verifier 'Autre liste : une entrée, une sortie, annoncées' @($r.code, $r.journal, $r.texte.Contains('ajouter compta@exemple.fr'), $r.texte.Contains('retirer lucas@exemple.fr')) @(0, @('membres alvin@exemple.fr,compta@exemple.fr'), $true, $true)

$global:E = Neuf
$r = Lancer @{} @("  $($APP.ToUpper()) ", $OBJET, 'alvin@exemple.fr', 'oui')
Verifier 'Sans paramètre : il demande ; identifiants nettoyés' @($r.code, $r.journal[2]) @(0, "application $APP $OBJET")
foreach ($cas in @(@('identifiant mal copié', @{ AppId = 'x'; ObjectId = $OBJET; Boites = 'alvin@exemple.fr' }, 'mal copié'), @('deux fois le même', @{ AppId = $APP; ObjectId = $APP; Boites = 'alvin@exemple.fr' }, 'sont les mêmes'),
    @('boîte inconnue', @{ AppId = $APP; ObjectId = $OBJET; Boites = 'zoe@exemple.fr' }, 'aucune boîte à cette adresse'), @('boîte partagée', @{ AppId = $APP; ObjectId = $OBJET; Boites = 'accueil@exemple.fr' }, 'pas la boîte d''une personne'),
    @('adresse différente du nom de connexion', @{ AppId = $APP; ObjectId = $OBJET; Boites = 'quentin@exemple.fr' }, 'son nom de connexion Microsoft est quentin@exemple.onmicrosoft.com'))) {
  $global:E = Neuf; $r = Lancer $cas[1] @(); Verifier "Refus : $($cas[0])" @($r.code, $r.journal.Count, $r.texte.Contains($cas[2])) @(1, 0, $true)
}

$global:E = Neuf; $global:E.figee = $true; $global:E.refus = 'droit'
$r = Lancer $tout @('oui')
Verifier 'Organisation jamais personnalisée : autorisée d''abord ; pas encore prise en compte, le script le dit' @($r.code, $r.journal[0], $r.texte.Contains('attendre une heure, puis relancer')) @(1, 'personnaliser', $true)
$r = Lancer $tout @('oui')
Verifier '… relancé, il ne refait que ce qui manque' @($r.code, $r.journal) @(0, @("droit Application Mail.Send $OBJET Studio expéditeurs"))

# Premier passage avec un mauvais ID de l'objet, ou arrêté juste après la création du groupe : le second corrige, sans rien oublier
$global:E = Neuf; $FAUX = '11111111-2222-4333-8444-555555555555'
$null = Lancer @{ AppId = $APP; ObjectId = $FAUX; Boites = 'alvin@exemple.fr, lucas@exemple.fr' } @('oui')
$r = Lancer $tout @('oui')
Verifier 'Mauvais ID de l''objet, corrigé : lien et droit refaits, annoncés' @($r.code, $r.journal, $r.texte.Contains("n'est pas le bon ($FAUX)"), @($global:E.pointeurs).Count, $r.texte.Contains('Tout est en place.')) @(0, @('- droit', "- application $FAUX", "application $APP $OBJET", "droit Application Mail.Send $OBJET Studio expéditeurs"), $true, 1, $true)
$global:E = Neuf; $global:E.refus = 'cacher'
$r = Lancer $tout @('oui')
Verifier 'Arrêté juste après la création du groupe' @($r.code, $r.journal) @(1, @('groupe studio-expediteurs Security Closed Closed', 'cacher'))
$r = Lancer $tout @('oui')
Verifier '… relancé, il cache le groupe et finit' @($r.code, $r.journal[0], $global:E.groupe.HiddenFromAddressListsEnabled, $r.texte.Contains('cacher le groupe du carnet d''adresses')) @(0, 'cacher', $true, $true)

$global:E.droits += [pscustomobject]@{ Nom = 'autre'; RoleName = 'Application Mail.Read'; AllowedResourceScope = 'Organization'; InScope = 'Not Run' }
$r = Lancer $tout @()
Verifier 'Un droit de trop : écart, envoi à ne pas ouvrir' @($r.code, $r.texte.Contains('droits inattendus'), $r.texte.Contains('Ne pas ouvrir'), $r.texte.Contains('attendre cinq minutes')) @(1, $true, $true, $true)
$global:E.droits = @([pscustomobject]@{ Nom = 'Capsul Studio, envoi de mails'; RoleName = 'Application Mail.Send'; AllowedResourceScope = 'Organization'; InScope = 'Not Run' })
$r = Lancer $tout @()
Verifier '… comme un droit sur toute la société' @($r.code, $r.texte.Contains('hors du groupe, serait acceptée')) @(1, $true)

$global:E = Neuf; $null = Lancer $tout @('oui')
$r = Lancer @{ Retirer = $true } @('non'); Verifier 'Retirer, sans « oui » : rien' @($r.code, $r.journal.Count, ($null -ne $global:E.groupe)) @(0, 0, $true)
$r = Lancer @{ Retirer = $true } @('oui'); Verifier 'Retirer : le droit, puis le reste' @($r.code, $r.journal) @(0, @('- droit', '- périmètre', "- application $OBJET", '- groupe'))
$r = Lancer @{ Retirer = $true } @(); Verifier '… une seconde fois : rien à retirer' @($r.code, $r.journal.Count, $r.texte.Contains('Rien à retirer')) @(0, 0, $true)

Verifier 'Aucune erreur d''Exchange passée sous silence' $global:E.passees.Count 0
Write-Host "$verifications vérifications, $echecs échec(s)."
exit [int]($echecs -gt 0)
